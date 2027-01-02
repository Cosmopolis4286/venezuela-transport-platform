import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  LIVE_POSITION_MAX_AGE_SECONDS,
  ROUTE_DEVIATION_METERS,
  PUBLIC_MAP_LAG_SECONDS,
  type BookingFollowLink,
  type BookingLive,
  type BookingLiveEta,
  type BookingLiveStatus,
  type DriverPositionRequest,
  type LiveMapVisibility,
  type LiveSharing,
  type LiveVehicle,
  type ParcelLive,
  type PublicFollow,
  type RouteLive,
} from '@vtp/shared-types';
import { and, asc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  bookingFollowLinks,
  bookings,
  tripDeviations,
  tripPositions,
  tripStopArrivals,
  trips,
} from '../bookings/bookings.schema.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { routeGeometries, routes, routeStops, stops } from '../network/network.schema.js';
import { users } from '../identity/identity.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { TtlCache } from '../../common/ttl-cache.js';
import { organizations } from '../organizations/organizations.schema.js';
import { estimateGpsEta } from './gps-eta.js';
import { metersOffRoute, type PathPoint } from './off-route.js';
import { buildTrack, type Track } from './track.js';

const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/**
 * The real-time map of a route's cars (ADR-062). Only the last position of a trip in course is
 * kept: it is erased when the driver marks the arrival, and the daily retention sweep removes forgotten ones.
 */
@Injectable()
export class LiveMapService {
  /** The road of a route (ADR-304); every position report and ETA asks for it, it rarely changes. */
  private readonly tracks = new TtlCache<Track | null>(60_000, 200);

  constructor(
    private readonly database: DatabaseService,
    private readonly bookings: BookingsService,
  ) {}

  /**
   * The driver's phone reports where the car is. Ignored (not an error) when the route has no map
   * or the driver is not sharing, so a phone that keeps sending after a pause costs nothing.
   */
  async report(driverUserId: string, tripId: string, input: DriverPositionRequest): Promise<void> {
    const trip = await this.drivenTrip(driverUserId, tripId);
    if (!trip.departedAt || trip.arrivedAt) {
      throw ApiException.conflict('The trip is not in course', 'TRIP_WRONG_STEP');
    }
    if (trip.liveMap === 'off' || !sharingNow(trip.sharing, trip.liveSharing)) return;
    await this.database.db
      .insert(tripPositions)
      .values({
        tripId,
        latitude: input.latitude,
        longitude: input.longitude,
        locatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: tripPositions.tripId,
        set: {
          // The public map shows the previous position until the last one is old enough (ADR-063).
          prevLatitude: tripPositions.latitude,
          prevLongitude: tripPositions.longitude,
          prevLocatedAt: tripPositions.locatedAt,
          latitude: input.latitude,
          longitude: input.longitude,
          locatedAt: new Date(),
        },
      });
    // A river bends: the straight line between stops says nothing about a boat (ADR-203).
    if (trip.mode !== 'boat') await this.trackDeviation(tripId, trip.routeId, input);
  }

  /**
   * Notes when the car leaves the route and when it is back (ADR-178). It needs every stop of the
   * route to have a location; without them nothing is measured. A failure here never stops the
   * position from being saved.
   */
  private trackOf(routeId: string): Promise<Track | null> {
    return this.tracks.get(routeId, async () => {
      const [row] = await this.database.db
        .select({ points: routeGeometries.points })
        .from(routeGeometries)
        .where(eq(routeGeometries.routeId, routeId));
      return row ? buildTrack(row.points) : null;
    });
  }

  private async trackDeviation(
    tripId: string,
    routeId: string,
    position: DriverPositionRequest,
  ): Promise<void> {
    try {
      const db = this.database.db;
      // With the road loaded, the car is measured against it (a curvy road no longer looks like a
      // deviation from the straight lines between stops); without it, against the stops.
      const track = await this.trackOf(routeId);
      let path: PathPoint[];
      if (track) {
        path = track.points;
      } else {
        const rows = await db
          .select({ location: stops.location })
          .from(routeStops)
          .innerJoin(stops, eq(stops.id, routeStops.stopId))
          .where(eq(routeStops.routeId, routeId))
          .orderBy(asc(routeStops.sequence));
        path = rows.flatMap((r) => (r.location ? [r.location] : []));
        if (path.length !== rows.length) return;
      }
      const meters = metersOffRoute({ x: position.longitude, y: position.latitude }, path);
      if (meters === null) return;
      if (meters > ROUTE_DEVIATION_METERS) {
        const rounded = Math.round(meters);
        await db
          .insert(tripDeviations)
          .values({ tripId, maxMeters: rounded })
          .onConflictDoUpdate({
            target: tripDeviations.tripId,
            targetWhere: isNull(tripDeviations.endedAt),
            set: {
              lastSeenAt: new Date(),
              maxMeters: sql`greatest(${tripDeviations.maxMeters}, ${rounded})`,
            },
          });
      } else {
        await this.closeDeviation(tripId);
      }
    } catch {
      // Measuring is a bonus; the map must keep working.
    }
  }

  private async closeDeviation(tripId: string): Promise<void> {
    await this.database.db
      .update(tripDeviations)
      .set({ endedAt: new Date() })
      .where(and(eq(tripDeviations.tripId, tripId), isNull(tripDeviations.endedAt)));
  }

  /** The driver turns sharing on (routes where it is theirs to start) or pauses it. */
  async setSharing(driverUserId: string, tripId: string, on: boolean): Promise<void> {
    const trip = await this.drivenTrip(driverUserId, tripId);
    if (trip.liveMap === 'off') {
      throw ApiException.conflict('This route has no live map', 'LIVE_MAP_OFF');
    }
    await this.database.db
      .insert(tripPositions)
      .values({ tripId, sharing: on })
      .onConflictDoUpdate({
        target: tripPositions.tripId,
        // Pausing hides the car at once: the last position is erased.
        set: on
          ? { sharing: true }
          : {
              sharing: false,
              latitude: null,
              longitude: null,
              locatedAt: null,
              prevLatitude: null,
              prevLongitude: null,
              prevLocatedAt: null,
            },
      });
    if (!on) await this.closeDeviation(tripId);
  }

  /** Erases a trip's position (arrival). */
  async clear(tripId: string): Promise<void> {
    await this.database.db.delete(tripPositions).where(eq(tripPositions.tripId, tripId));
    await this.closeDeviation(tripId);
  }

  /** Public: the cars of a route on the way, when the line shows its map to everyone. */
  async routeLive(routeId: string): Promise<RouteLive> {
    const [route] = await this.database.db
      .select({ id: routes.id, name: routes.name, liveMap: routes.liveMap })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routes.id, routeId),
          eq(routes.status, 'active'),
          eq(organizations.status, 'active'),
        ),
      );
    if (!route) throw notFound('Route not found');
    const visibility = route.liveMap as LiveMapVisibility;
    const empty: RouteLive = { routeId: route.id, routeName: route.name, visibility, vehicles: [] };
    if (visibility !== 'public') return empty;

    const rows = await this.database.db
      .select({
        tripId: trips.id,
        departsAt: trips.departsAt,
        capacity: trips.capacity,
        latitude: tripPositions.latitude,
        longitude: tripPositions.longitude,
        locatedAt: tripPositions.locatedAt,
        prevLatitude: tripPositions.prevLatitude,
        prevLongitude: tripPositions.prevLongitude,
        prevLocatedAt: tripPositions.prevLocatedAt,
      })
      .from(tripPositions)
      .innerJoin(trips, eq(trips.id, tripPositions.tripId))
      .where(
        and(
          eq(trips.routeId, routeId),
          eq(trips.status, 'scheduled'),
          isNotNull(trips.departedAt),
          isNull(trips.arrivedAt),
          gt(tripPositions.locatedAt, freshSince()),
        ),
      );
    if (!rows.length) return empty;
    const taken = new Map<string, number>();
    for (const count of await this.bookings.seatCounts(rows.map((r) => r.tripId))) {
      taken.set(count.tripId, (taken.get(count.tripId) ?? 0) + count.seats);
    }
    // The public sees each car with a short lag (ADR-063): the last position only once it is
    // PUBLIC_MAP_LAG_SECONDS old, else the one before it.
    const lagged = Date.now() - PUBLIC_MAP_LAG_SECONDS * 1000;
    const vehicles: LiveVehicle[] = rows.flatMap((row) => {
      const useLast = row.locatedAt!.getTime() <= lagged;
      const at = useLast ? row.locatedAt : row.prevLocatedAt;
      const latitude = useLast ? row.latitude : row.prevLatitude;
      const longitude = useLast ? row.longitude : row.prevLongitude;
      if (!at || latitude === null || longitude === null || at < freshSince()) return [];
      return [
        {
          tripId: row.tripId,
          departsAt: row.departsAt.toISOString(),
          seats: row.capacity,
          seatsAvailable: Math.max(0, row.capacity - (taken.get(row.tripId) ?? 0)),
          position: { latitude, longitude, updatedAt: at.toISOString() },
        },
      ];
    });
    return { ...empty, vehicles };
  }

  /**
   * The car carrying a parcel, for whoever holds its tracking code (ADR-338). Only on routes that
   * show their cars to the public (a parcel's sender holds no ticket), with the public lag of
   * ADR-063. Null whenever there is nothing honest to show.
   */
  async parcelLive(tripId: string | null, destinationStopId: string): Promise<ParcelLive | null> {
    if (!tripId) return null;
    const [row] = await this.database.db
      .select({
        liveMap: routes.liveMap,
        liveSharing: routes.liveSharing,
        sharing: tripPositions.sharing,
        routeId: trips.routeId,
        mode: routes.mode,
        departedAt: trips.departedAt,
        arrivedAt: trips.arrivedAt,
        status: trips.status,
        destinationArrivedAt: tripStopArrivals.arrivedAt,
        latitude: tripPositions.latitude,
        longitude: tripPositions.longitude,
        locatedAt: tripPositions.locatedAt,
        prevLatitude: tripPositions.prevLatitude,
        prevLongitude: tripPositions.prevLongitude,
        prevLocatedAt: tripPositions.prevLocatedAt,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(tripPositions, eq(tripPositions.tripId, trips.id))
      .leftJoin(
        tripStopArrivals,
        and(eq(tripStopArrivals.tripId, trips.id), eq(tripStopArrivals.stopId, destinationStopId)),
      )
      .where(eq(trips.id, tripId));
    if (!row || row.liveMap !== 'public' || row.status !== 'scheduled') return null;
    if (!row.departedAt || row.arrivedAt || row.destinationArrivedAt) return null;
    if (!(row.sharing ?? row.liveSharing === 'auto')) return null;
    const lagged = Date.now() - PUBLIC_MAP_LAG_SECONDS * 1000;
    const useLast = Boolean(row.locatedAt && row.locatedAt.getTime() <= lagged);
    const at = useLast ? row.locatedAt : row.prevLocatedAt;
    const latitude = useLast ? row.latitude : row.prevLatitude;
    const longitude = useLast ? row.longitude : row.prevLongitude;
    if (!at || latitude === null || longitude === null || at < freshSince()) return null;
    const position = { latitude, longitude, updatedAt: at.toISOString() };
    const estimate =
      row.mode !== 'boat'
        ? await this.estimateBookingEta(row.routeId, destinationStopId, position, row.departedAt)
        : null;
    return {
      position,
      eta: estimate ? { earliestAt: estimate.earliestAt, latestAt: estimate.latestAt } : null,
    };
  }

  /** Where the car of the passenger's paid booking is (any visibility but `off`). */
  async bookingLive(userId: string, bookingId: string): Promise<BookingLive> {
    return this.liveOfBooking(bookingId, userId);
  }

  /** The same view for the private follow link, where there is no signed-in user (`userId` null). */
  private async liveOfBooking(bookingId: string, userId: string | null): Promise<BookingLive> {
    const [row] = await this.database.db
      .select({
        liveMap: routes.liveMap,
        liveSharing: routes.liveSharing,
        sharing: tripPositions.sharing,
        routeId: trips.routeId,
        mode: routes.mode,
        toStopId: bookings.toStopId,
        departedAt: trips.departedAt,
        arrivedAt: trips.arrivedAt,
        destinationArrivedAt: tripStopArrivals.arrivedAt,
        latitude: tripPositions.latitude,
        longitude: tripPositions.longitude,
        locatedAt: tripPositions.locatedAt,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(tripPositions, eq(tripPositions.tripId, trips.id))
      .leftJoin(
        tripStopArrivals,
        and(eq(tripStopArrivals.tripId, trips.id), eq(tripStopArrivals.stopId, bookings.toStopId)),
      )
      .where(
        and(
          eq(bookings.id, bookingId),
          userId === null ? undefined : eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
        ),
      );
    if (!row) throw notFound('Booking not found');
    const visibility = row.liveMap as LiveMapVisibility;
    const sharing = row.sharing ?? row.liveSharing === 'auto';
    const fresh = Boolean(row.locatedAt && row.locatedAt.getTime() > freshSince().getTime());
    const status: BookingLiveStatus =
      visibility === 'off'
        ? 'unavailable'
        : row.destinationArrivedAt || row.arrivedAt
          ? 'arrived'
          : !row.departedAt
            ? 'not_started'
            : !sharing
              ? 'paused'
              : !fresh
                ? 'no_signal'
                : 'sharing';
    const position =
      status === 'sharing' && row.latitude !== null && row.longitude !== null && row.locatedAt
        ? {
            latitude: row.latitude,
            longitude: row.longitude,
            updatedAt: row.locatedAt.toISOString(),
          }
        : null;
    let eta: BookingLiveEta | null = null;
    if (position && row.departedAt && row.mode !== 'boat') {
      eta = await this.estimateBookingEta(row.routeId, row.toStopId, position, row.departedAt);
    }
    return { visibility, status, position, eta };
  }

  // --- The link a relative follows the trip with --------------------------------------------

  /** The passenger switches the link on (or gets the same one again if it was already on). */
  async createFollowLink(userId: string, bookingId: string): Promise<BookingFollowLink> {
    const [booking] = await this.database.db
      .select({ id: bookings.id, arrivedAt: trips.arrivedAt })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          eq(bookings.id, bookingId),
          eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
        ),
      );
    if (!booking) throw notFound('Booking not found');
    if (booking.arrivedAt) {
      throw ApiException.conflict('The trip already arrived', 'TRIP_WRONG_STEP');
    }
    const fresh = randomBytes(18).toString('base64url');
    // One row per booking: switching it on again after switching it off gives a NEW secret, so an
    // old copy of the link never comes back to life.
    const [existing] = await this.database.db
      .select()
      .from(bookingFollowLinks)
      .where(eq(bookingFollowLinks.bookingId, bookingId));
    if (existing && !existing.revokedAt) return { token: existing.token };
    await this.database.db
      .insert(bookingFollowLinks)
      .values({ bookingId, token: fresh })
      .onConflictDoUpdate({
        target: bookingFollowLinks.bookingId,
        set: { token: fresh, revokedAt: null, createdAt: new Date() },
      });
    return { token: fresh };
  }

  /** The passenger switches it off: the link stops working at once. Idempotent. */
  async revokeFollowLink(userId: string, bookingId: string): Promise<void> {
    const [owned] = await this.database.db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
    if (!owned) throw notFound('Booking not found');
    await this.database.db
      .update(bookingFollowLinks)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(bookingFollowLinks.bookingId, bookingId), isNull(bookingFollowLinks.revokedAt)),
      );
  }

  /**
   * Public: what the relative sees. Only while the paid booking stands, the link is on and the trip
   * has not arrived; anything else is a plain 404 (no hint of why).
   */
  async followView(token: string): Promise<PublicFollow> {
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw notFound('Link not found');
    const [row] = await this.database.db
      .select({
        bookingId: bookings.id,
        line: organizations.tradeName,
        legalName: organizations.legalName,
        routeName: routes.name,
        fromStop: sql<string>`(select name from stops where id = ${bookings.fromStopId})`,
        toStop: sql<string>`(select name from stops where id = ${bookings.toStopId})`,
        departsAt: trips.departsAt,
        arrivedAt: trips.arrivedAt,
        plate: vehicles.plate,
        label: vehicles.label,
        driverFirstName: users.firstName,
      })
      .from(bookingFollowLinks)
      .innerJoin(bookings, eq(bookings.id, bookingFollowLinks.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(organizations, eq(organizations.id, trips.organizationId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .leftJoin(users, eq(users.id, trips.driverUserId))
      .where(
        and(
          eq(bookingFollowLinks.token, token),
          isNull(bookingFollowLinks.revokedAt),
          eq(bookings.status, 'confirmed'),
          eq(trips.status, 'scheduled'),
          isNull(trips.arrivedAt),
        ),
      );
    if (!row) throw notFound('Link not found');
    const live = await this.liveOfBooking(row.bookingId, null);
    // The line's own map setting rules: a line without a map shows no position, only the times.
    if (live.status === 'arrived') throw notFound('Link not found');
    return {
      line: row.line ?? row.legalName,
      from: row.fromStop,
      to: row.toStop,
      departsAt: row.departsAt.toISOString(),
      status: live.status,
      position: live.position,
      eta: live.eta,
      vehicle: row.plate ? { plate: row.plate, label: row.label } : null,
      driverFirstName: row.driverFirstName,
    };
  }

  /** Estimate only when the route geometry and the latest GPS progress are trustworthy. */
  private async estimateBookingEta(
    routeId: string,
    destinationStopId: string,
    position: NonNullable<BookingLive['position']>,
    departedAt: Date,
  ): Promise<BookingLiveEta | null> {
    const rows = await this.database.db
      .select({
        stopId: routeStops.stopId,
        minutesFromOrigin: routeStops.minutesFromOrigin,
        location: stops.location,
      })
      .from(routeStops)
      .innerJoin(stops, eq(stops.id, routeStops.stopId))
      .where(eq(routeStops.routeId, routeId))
      .orderBy(asc(routeStops.sequence));
    const estimate = estimateGpsEta({
      position: { x: position.longitude, y: position.latitude },
      stops: rows,
      destinationStopId,
      departedAt,
      track: await this.trackOf(routeId),
    });
    return estimate ? { ...estimate, updatedAt: position.updatedAt } : null;
  }

  /** A trip the user drives, with the route's map settings and the driver's choice for it. */
  private async drivenTrip(driverUserId: string, tripId: string) {
    const [row] = await this.database.db
      .select({
        routeId: trips.routeId,
        mode: routes.mode,
        departedAt: trips.departedAt,
        arrivedAt: trips.arrivedAt,
        liveMap: routes.liveMap,
        liveSharing: routes.liveSharing,
        sharing: tripPositions.sharing,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(tripPositions, eq(tripPositions.tripId, trips.id))
      .where(
        and(
          eq(trips.id, tripId),
          eq(trips.driverUserId, driverUserId),
          eq(trips.status, 'scheduled'),
        ),
      );
    if (!row) throw notFound('Trip not found');
    return {
      ...row,
      liveMap: row.liveMap as LiveMapVisibility,
      liveSharing: row.liveSharing as LiveSharing,
    };
  }
}

/** Sharing now: the driver's own choice for the trip, else the route's default. */
export function sharingNow(choice: boolean | null, routeDefault: LiveSharing): boolean {
  return choice ?? routeDefault === 'auto';
}

const freshSince = () => new Date(Date.now() - LIVE_POSITION_MAX_AGE_SECONDS * 1000);
