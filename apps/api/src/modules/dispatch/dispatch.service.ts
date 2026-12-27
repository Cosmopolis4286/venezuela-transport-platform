import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DEPART_EARLY_HOURS,
  DRIVER_DEPARTURE_AHEAD_HOURS,
  DISPATCH_HISTORY_ACTIONS,
  DRIVER_DEPARTURE_MAX_SEATS,
  WAIT_AT_STOP_MINUTES,
  NETWORK_UTC_OFFSET,
  offlineTime,
  rolesWith,
  toNetworkIso,
  type AssignTripRequest,
  type ClaimDepartureRequest,
  type OpenDeparture,
  DRIVER_CLAIM_AHEAD_DAYS,
  DRIVER_SCHEDULED_AHEAD_DAYS,
  DRIVER_SCHEDULED_MAX_OPEN,
  type DispatchBoard,
  type DispatchDeparture,
  type DispatchHistoryAction,
  type DispatchHistoryEntry,
  type DriverManifest,
  type DriverRouteOption,
  type DriverTrip,
  type LiveMapVisibility,
  type LiveSharing,
  type PublishDepartureRequest,
  type PublishProvisionalDepartureRequest,
  PROVISIONAL_MAX_PRICE_USD,
  type SetDepartureDelayRequest,
  type SetDepartureDelayResult,
  type SetServiceNoticeRequest,
  type SetServiceNoticeResult,
  type TripDriver,
  normalizeAmenities,
} from '@vtp/shared-types';
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { departureText } from '../notifications/format.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WaitlistService } from '../waitlist/waitlist.service.js';
import { boatSafetyProblem } from './boat-safety.js';
import {
  bookingPassengers,
  bookings,
  trips,
  tripPositions,
  tripStopArrivals,
  type TripRow,
} from '../bookings/bookings.schema.js';
import { ConnectionsService } from '../bookings/connections.service.js';
import { BookingsService, summary } from '../bookings/bookings.service.js';
import { TripsService } from '../bookings/trips.service.js';
import { vehicleDocuments, vehicles } from '../fleet/fleet.schema.js';
import { VehiclesService } from '../fleet/vehicles.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  addDays,
  isCalendarDate,
  MAX_MINUTES_FROM_ORIGIN,
  occurrenceOnServiceDate,
  todayInVenezuela,
} from '../network/departures.js';
import { closedDatesBySchedule } from '../network/closures.js';
import { fillToDepartOf } from '../network/search.service.js';
import {
  routeFares,
  routes,
  routeSchedules,
  routeStops,
  stopProposals,
  stops,
} from '../network/network.schema.js';
import { StopsService } from '../network/stops.service.js';
import { LiveMapService, sharingNow } from './live-map.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { parcels } from '../parcels/parcels.schema.js';

/** How far back and ahead the board and assignments reach. */
const PAST_DAYS = 7;
const AHEAD_DAYS = 180;
/** Drivers see their trips until this long after arrival. */
const DRIVER_GRACE_MS = 12 * 3600_000;
/** A departure marked more than this long ago (sent late from offline) is not announced. */
const STALE_DEPARTURE_MS = 15 * 60_000;
const MINUTE_MS = 60_000;

const DRIVING_ROLES = rolesWith('trips.drive');

const conflict = ApiException.conflict;
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const tripNotFound = () => new ApiException('NOT_FOUND', 'Trip not found', HttpStatus.NOT_FOUND);

interface RouteEnds {
  firstStopId: string;
  lastStopId: string;
  /** Minutes from the origin to the last stop. */
  duration: number;
}

/** Assigns vehicles and drivers to trips, and shows drivers their trips. */
@Injectable()
export class DispatchService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly bookings: BookingsService,
    private readonly connections: ConnectionsService,
    private readonly trips: TripsService,
    private readonly vehicles: VehiclesService,
    private readonly stops: StopsService,
    private readonly notifications: NotificationsService,
    private readonly liveMap: LiveMapService,
    private readonly waitlist: WaitlistService,
    private readonly config: AppConfigService,
  ) {}

  /** Every departure of the organization on `date`, booked or not, with its assignment. */
  async board(organizationId: string, date: string): Promise<DispatchBoard> {
    assertDate(date, PAST_DAYS);
    const [schedules, booked, fleet, drivers] = await Promise.all([
      this.database.db
        .select({
          schedule: routeSchedules,
          route: { id: routes.id, name: routes.name, status: routes.status, mode: routes.mode },
        })
        .from(routeSchedules)
        .innerJoin(routes, eq(routes.id, routeSchedules.routeId))
        .where(eq(routes.organizationId, organizationId)),
      this.bookings.tripsOn(organizationId, date),
      this.vehicles.list(organizationId),
      this.drivers(organizationId),
    ]);
    const operationalRows = booked.length
      ? await this.database.db
          .select({
            id: trips.id,
            confirmedAt: trips.confirmedAt,
            vehicleAvailability: vehicles.availability,
            vehicleActive: vehicles.active,
          })
          .from(trips)
          .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
          .where(
            inArray(
              trips.id,
              booked.map((trip) => trip.id),
            ),
          )
      : [];
    const operationalById = new Map(operationalRows.map((row) => [row.id, row]));
    const ends = await this.routeEnds(schedules.map((s) => s.route.id));
    const byId = new Map(schedules.map((s) => [s.schedule.id, s]));

    const departures: DispatchDeparture[] = booked.map((trip) => {
      const departsAt = `${trip.serviceDate}T${trip.departureTime}:00${NETWORK_UTC_OFFSET}`;
      const operational = operationalById.get(trip.id);
      const vehicleUnavailable =
        (!!operational?.vehicleAvailability && operational.vehicleAvailability !== 'available') ||
        operational?.vehicleActive === false;
      const operationalStatus: DispatchDeparture['operationalStatus'] = vehicleUnavailable
        ? 'vehicle_unavailable'
        : operational?.confirmedAt
          ? 'confirmed'
          : 'pending';
      return {
        scheduleId: trip.scheduleId,
        serviceDate: trip.serviceDate,
        tripId: trip.id,
        route: trip.route,
        mode: byId.get(trip.scheduleId)?.route.mode ?? 'bus',
        departsAt,
        arrivesAt: later(departsAt, ends.get(trip.route.id)?.duration ?? 0),
        serviceClass: trip.serviceClass,
        amenities: normalizeAmenities(byId.get(trip.scheduleId)?.schedule.amenities),
        seatLayoutId: byId.get(trip.scheduleId)?.schedule.seatLayoutId ?? null,
        capacity: trip.capacity,
        soldSeats: trip.soldSeats,
        heldSeats: trip.heldSeats,
        vehicle: trip.vehicle,
        driver: trip.driver,
        departedAt: trip.departedAt,
        arrivedAt: trip.arrivedAt,
        confirmedAt: operational?.confirmedAt?.toISOString() ?? null,
        operationalStatus,
        cancellation: trip.cancellation,
        delay: trip.delay,
      };
    });
    const withTrip = new Set(booked.map((t) => t.scheduleId));
    // Days the line marked as no service (ADR-085): nothing to dispatch.
    const closed = await closedDatesBySchedule(
      this.database.db,
      schedules.map((s) => ({ id: s.schedule.id, routeId: s.route.id })),
      date,
    );
    for (const { schedule, route } of schedules) {
      if (closed.get(schedule.id)?.has(date)) continue;
      const end = ends.get(route.id);
      if (withTrip.has(schedule.id) || !schedule.active || route.status !== 'active' || !end) {
        continue;
      }
      const occurrence = occurrenceOnServiceDate(date, schedule, 0, end.duration);
      if (!occurrence) continue;
      departures.push({
        scheduleId: schedule.id,
        serviceDate: date,
        tripId: null,
        route: { id: route.id, name: route.name },
        mode: route.mode,
        departsAt: occurrence.departsAt,
        arrivesAt: occurrence.arrivesAt,
        serviceClass: schedule.serviceClass,
        amenities: normalizeAmenities(schedule.amenities),
        seatLayoutId: schedule.seatLayoutId,
        capacity: schedule.seats,
        soldSeats: 0,
        heldSeats: 0,
        vehicle: null,
        driver: null,
        departedAt: null,
        arrivedAt: null,
        confirmedAt: null,
        operationalStatus: 'pending',
        cancellation: null,
        delay: null,
      });
    }
    return {
      date,
      departures: departures.sort(
        (a, b) =>
          a.departsAt.localeCompare(b.departsAt) || a.route.name.localeCompare(b.route.name),
      ),
      vehicles: fleet
        .filter((v) => v.active)
        .map((v) => ({
          id: v.id,
          plate: v.plate,
          label: v.label,
          amenities: v.amenities,
          mode: v.mode,
          seatLayoutId: v.seatLayout?.id ?? null,
          documentAlert: v.documentAlert,
          availability: v.availability,
        })),
      drivers,
    };
  }

  /**
   * Sets the vehicle and driver of one departure. A vehicle must be active and have the
   * departure's seat map (when both have one); neither may be on another trip at the same time.
   */
  async assign(
    access: OrganizationAccess,
    input: AssignTripRequest,
    actor: Authenticated,
    meta: RequestMeta,
    options: { onlyIfFree?: boolean } = {},
  ): Promise<DispatchDeparture> {
    const organizationId = access.organization.id;
    assertDate(input.serviceDate, 1);
    const vehicle = input.vehicleId
      ? await this.vehicles.require(organizationId, input.vehicleId)
      : null;
    if (vehicle && !vehicle.active) throw conflict('This vehicle is inactive', 'VEHICLE_INACTIVE');
    // A broken-down vehicle or one in maintenance stays in the fleet but does not run (ADR-146).
    if (vehicle && vehicle.availability !== 'available') {
      throw conflict('This vehicle is broken down or in maintenance', 'VEHICLE_UNAVAILABLE');
    }
    if (vehicle) {
      // No bus leaves without valid liability insurance (RCV) on the day of the trip; other
      // documents only warn (decided by the product owner).
      const [insurance] = await this.database.db
        .select({ expiresOn: vehicleDocuments.expiresOn })
        .from(vehicleDocuments)
        .where(
          and(eq(vehicleDocuments.vehicleId, vehicle.id), eq(vehicleDocuments.kind, 'insurance')),
        );
      // RCV is a road-vehicle requirement; boats are governed by their own river-safety papers.
      if (vehicle.mode !== 'boat') {
        if (!insurance) {
          throw conflict(
            'The vehicle has no registered liability insurance (RCV)',
            'VEHICLE_INSURANCE_MISSING',
          );
        }
        if (insurance.expiresOn < input.serviceDate) {
          throw conflict(
            'The vehicle liability insurance (RCV) is expired on that date',
            'VEHICLE_INSURANCE_EXPIRED',
          );
        }
      }
    }
    if (
      input.driverUserId &&
      !(await this.drivers(organizationId)).some((d) => d.userId === input.driverUserId)
    ) {
      throw invalid('The driver must be a member whose role drives');
    }
    // A line the platform runs: an independent driver's vehicle goes only with its owner (ADR-039).
    if (
      access.organization.operatedByPlatform &&
      vehicle?.ownerUserId &&
      input.driverUserId &&
      vehicle.ownerUserId !== input.driverUserId
    ) {
      throw conflict('Independent drivers use only their own vehicle', 'VEHICLE_NOT_YOURS');
    }
    const trip = await this.trips.ensure(organizationId, input.scheduleId, input.serviceDate);
    if (trip.status !== 'scheduled') throw conflict('This trip is cancelled', 'TRIP_CANCELLED');
    const [schedule] = await this.database.db
      .select({ seatLayoutId: routeSchedules.seatLayoutId, mode: routes.mode })
      .from(routeSchedules)
      .innerJoin(routes, eq(routes.id, routeSchedules.routeId))
      .where(eq(routeSchedules.id, trip.scheduleId));
    if (vehicle && schedule && vehicle.mode !== schedule.mode) {
      throw conflict('This vehicle is of a different kind than the route', 'VEHICLE_MODE_MISMATCH');
    }
    if (vehicle?.mode === 'boat') {
      // A boat needs a known capacity, a life jacket per seat and its own papers (ADR-202).
      const papers = await this.database.db
        .select({ kind: vehicleDocuments.kind, expiresOn: vehicleDocuments.expiresOn })
        .from(vehicleDocuments)
        .where(eq(vehicleDocuments.vehicleId, vehicle.id));
      const problem = boatSafetyProblem({
        passengerCapacity: vehicle.passengerCapacity,
        lifeJackets: vehicle.lifeJackets,
        seats: trip.capacity,
        documents: papers,
        serviceDate: input.serviceDate,
      });
      if (problem) throw conflict(problem.message, problem.reason);
    }
    if (
      vehicle?.seatLayoutId &&
      schedule?.seatLayoutId &&
      vehicle.seatLayoutId !== schedule.seatLayoutId
    ) {
      throw conflict(
        'This vehicle has a different seat map than the departure',
        'VEHICLE_LAYOUT_MISMATCH',
      );
    }

    const duration = (await this.routeEnds([trip.routeId])).get(trip.routeId)?.duration ?? 0;
    const window = { start: trip.departsAt, end: new Date(+trip.departsAt + duration * MINUTE_MS) };
    await this.database.db.transaction(async (tx) => {
      // Serializes assignments of the same vehicle or driver, whatever the organization.
      for (const key of [input.vehicleId, input.driverUserId].filter(Boolean).sort()) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
      }
      if (options.onlyIfFree) {
        // Taking a free departure: lock its row so only the first driver gets it (ADR-205).
        const [current] = await tx
          .select({ driverUserId: trips.driverUserId })
          .from(trips)
          .where(eq(trips.id, trip.id))
          .for('update');
        if (current?.driverUserId) {
          throw conflict('Another driver already took this departure', 'DEPARTURE_ALREADY_TAKEN');
        }
      }
      if (
        input.vehicleId &&
        (await this.busy(tx, trips.vehicleId, input.vehicleId, trip, window))
      ) {
        throw conflict('This vehicle is on another trip at that time', 'VEHICLE_BUSY');
      }
      if (
        input.driverUserId &&
        (await this.busy(tx, trips.driverUserId, input.driverUserId, trip, window))
      ) {
        throw conflict('This driver is on another trip at that time', 'DRIVER_BUSY');
      }
      await tx
        .update(trips)
        .set({
          vehicleId: input.vehicleId,
          driverUserId: input.driverUserId,
          ...(trip.vehicleId !== input.vehicleId || trip.driverUserId !== input.driverUserId
            ? { confirmedAt: null, confirmedByUserId: null }
            : {}),
        })
        .where(eq(trips.id, trip.id));
    });
    await this.audit.record({
      action: 'trip.assigned',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: trip.id,
      ip: meta.ip,
      metadata: {
        organizationId,
        vehicleId: input.vehicleId,
        driverUserId: input.driverUserId,
      },
    });
    if (input.driverUserId && input.driverUserId !== trip.driverUserId) {
      const driverUserId = input.driverUserId;
      this.notifications.later(async () => {
        const [route] = await this.database.db
          .select({ name: routes.name })
          .from(routes)
          .where(eq(routes.id, trip.routeId));
        return {
          kind: 'trip_assigned',
          userIds: [driverUserId],
          app: 'transport',
          reference: { key: 'tripId', id: trip.id },
          text: (m, locale) =>
            m.tripAssigned(
              route?.name ?? '',
              departureText(trip.departsAt, locale),
              vehicle?.plate ?? null,
            ),
        };
      });
    }
    const board = await this.board(organizationId, trip.serviceDate);
    return board.departures.find((d) => d.tripId === trip.id)!;
  }

  /** The last changes to a departure of this organization: who assigned, confirmed, delayed… */
  async history(organizationId: string, tripId: string): Promise<DispatchHistoryEntry[]> {
    const db = this.database.db;
    const [own] = await db
      .select({ id: trips.id })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(and(eq(trips.id, tripId), eq(routes.organizationId, organizationId)));
    if (!own) throw new ApiException('NOT_FOUND', 'Trip not found', HttpStatus.NOT_FOUND);
    const events = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.targetType, 'trip'),
          eq(auditEvents.targetId, tripId),
          inArray(auditEvents.action, [...DISPATCH_HISTORY_ACTIONS]),
        ),
      )
      .orderBy(desc(auditEvents.createdAt))
      .limit(30);
    const meta = (e: (typeof events)[number]) => (e.metadata ?? {}) as Record<string, unknown>;
    const ids = (key: string) => [
      ...new Set(events.map((e) => meta(e)[key]).filter((v): v is string => typeof v === 'string')),
    ];
    const actorIds = [...new Set(events.map((e) => e.actorUserId).filter((v): v is string => !!v))];
    const driverIds = ids('driverUserId');
    const vehicleIds = ids('vehicleId');
    const [people, cars] = await Promise.all([
      actorIds.length || driverIds.length
        ? db
            .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
            .from(users)
            .where(inArray(users.id, [...actorIds, ...driverIds]))
        : [],
      vehicleIds.length
        ? db
            .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
            .from(vehicles)
            .where(inArray(vehicles.id, vehicleIds))
        : [],
    ]);
    const person = new Map(people.map((p) => [p.id, p]));
    const car = new Map(cars.map((c) => [c.id, c.label ? `${c.plate} · ${c.label}` : c.plate]));
    return events.map((e) => {
      const m = meta(e);
      const actor = e.actorUserId ? person.get(e.actorUserId) : undefined;
      const driver = typeof m.driverUserId === 'string' ? person.get(m.driverUserId) : undefined;
      return {
        at: e.createdAt.toISOString(),
        action: e.action as DispatchHistoryAction,
        actor: actor ? { firstName: actor.firstName, lastName: actor.lastName } : null,
        vehicle: typeof m.vehicleId === 'string' ? (car.get(m.vehicleId) ?? null) : null,
        driver: driver ? [driver.firstName, driver.lastName].filter(Boolean).join(' ') : null,
        minutes: typeof m.minutes === 'number' ? m.minutes : null,
        reason: typeof m.reason === 'string' ? m.reason : null,
      };
    });
  }

  /** Explicit confirmation by the carrier for one schedule and service date. */
  async confirmDeparture(
    access: OrganizationAccess,
    input: { scheduleId: string; serviceDate: string },
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<DispatchDeparture> {
    const organizationId = access.organization.id;
    assertDate(input.serviceDate, 1);
    const trip = await this.trips.ensure(organizationId, input.scheduleId, input.serviceDate);
    const now = new Date();
    const confirmed = await this.database.db.transaction(async (tx) => {
      const [locked] = await tx.select().from(trips).where(eq(trips.id, trip.id)).for('update');
      if (!locked || locked.status !== 'scheduled' || locked.departedAt) {
        throw conflict('This departure can no longer be confirmed', 'TRIP_WRONG_STEP');
      }
      if (!locked.vehicleId || !locked.driverUserId) {
        throw conflict(
          'Assign both a vehicle and a driver before confirming',
          'DEPARTURE_ASSIGNMENT_REQUIRED',
        );
      }
      const [assignedVehicle] = await tx
        .select({ active: vehicles.active, availability: vehicles.availability })
        .from(vehicles)
        .where(eq(vehicles.id, locked.vehicleId))
        .for('share');
      if (!assignedVehicle?.active || assignedVehicle.availability !== 'available') {
        throw conflict('The assigned vehicle is not available', 'VEHICLE_UNAVAILABLE');
      }
      if (locked.confirmedAt) return false;
      await tx
        .update(trips)
        .set({ confirmedAt: now, confirmedByUserId: actor.user.id })
        .where(eq(trips.id, locked.id));
      return true;
    });
    if (confirmed) {
      await this.audit.record({
        action: 'trip.operationally_confirmed',
        actorUserId: actor.user.id,
        targetType: 'trip',
        targetId: trip.id,
        ip: meta.ip,
        metadata: {
          organizationId,
          scheduleId: input.scheduleId,
          serviceDate: input.serviceDate,
          vehicleId: trip.vehicleId,
          driverUserId: trip.driverUserId,
        },
      });
    }
    const board = await this.board(organizationId, input.serviceDate);
    const departure = board.departures.find((item) => item.tripId === trip.id);
    if (!departure) throw tripNotFound();
    if (departure.operationalStatus !== 'confirmed') {
      throw conflict(
        'The assigned vehicle is unavailable; the departure remains blocked',
        'VEHICLE_UNAVAILABLE',
      );
    }
    return departure;
  }

  /**
   * The assigned driver marks that the bus left (from `DEPART_EARLY_HOURS` before the scheduled
   * departure) and later that it arrived. Each step happens once and in order.
   */
  async markTrip(
    actor: Authenticated,
    tripId: string,
    step: 'depart' | 'arrive',
    meta: RequestMeta,
    /** When the driver tapped it, if marked without signal and sent later (ADR-051). */
    at?: string,
  ): Promise<DriverTrip> {
    const [row] = await this.drivenTrips(actor.user.id, null, tripId);
    if (!row) throw tripNotFound();
    let now = new Date(offlineTime(at, Date.now()));
    if (step === 'arrive' && row.trip.departedAt && now < row.trip.departedAt) {
      // The phone's clock was behind: never arrive before leaving.
      now = row.trip.departedAt;
    }
    if (step === 'depart' && +row.trip.departsAt - DEPART_EARLY_HOURS * 3_600_000 > +now) {
      throw conflict('Too early to mark the departure', 'TRIP_TOO_EARLY');
    }
    const updated = await this.database.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({
          confirmedAt: trips.confirmedAt,
          vehicleId: trips.vehicleId,
          departedAt: trips.departedAt,
          arrivedAt: trips.arrivedAt,
        })
        .from(trips)
        .where(eq(trips.id, tripId))
        .for('update');
      if (!locked) return false;
      if (step === 'depart') {
        if (this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') && !locked.confirmedAt) {
          throw conflict('The carrier has not confirmed this departure', 'DEPARTURE_NOT_CONFIRMED');
        }
        if (locked.vehicleId) {
          const [assignedVehicle] = await tx
            .select({ availability: vehicles.availability, active: vehicles.active })
            .from(vehicles)
            .where(eq(vehicles.id, locked.vehicleId))
            .for('share');
          if (!assignedVehicle?.active || assignedVehicle.availability !== 'available') {
            throw conflict('The assigned vehicle is unavailable', 'VEHICLE_UNAVAILABLE');
          }
        }
        if (locked.departedAt) return false;
      } else if (!locked.departedAt || locked.arrivedAt) {
        return false;
      }
      await tx
        .update(trips)
        .set(step === 'depart' ? { departedAt: now } : { arrivedAt: now })
        .where(eq(trips.id, tripId));
      return true;
    });
    if (!updated) {
      throw conflict(
        step === 'depart' ? 'The departure was already marked' : 'Mark the departure first, once',
        'TRIP_WRONG_STEP',
      );
    }
    // The car arrived: its position is not kept (ADR-062).
    if (step === 'arrive') {
      await this.liveMap.clear(tripId);
      await this.notifyDestinationArrivals(tripId, row.route.name);
    }
    // Departure marked while the phone had no signal and sent much later: the news is stale.
    if (step === 'depart' && Date.now() - +now < STALE_DEPARTURE_MS) {
      const holders = await this.database.db
        .selectDistinct({ userId: bookings.userId })
        .from(bookings)
        .where(and(eq(bookings.tripId, tripId), eq(bookings.status, 'confirmed')));
      for (const { userId } of holders) {
        this.notifications.send({
          kind: 'trip_departed',
          userIds: [userId],
          app: 'passenger',
          reference: { key: 'tripId', id: tripId },
          text: (m) => m.tripDeparted(row.route.name, row.vehicle?.plate ?? null),
        });
      }
    }
    await this.audit.record({
      action: step === 'depart' ? 'trip.departed' : 'trip.arrived',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
    });
    const [trip] = await this.toDriverTrips(
      await this.drivenTrips(actor.user.id, null, tripId),
      null,
    );
    return trip!;
  }

  /** Notify each confirmed booking when its own destination has been reached. */
  private async notifyDestinationArrivals(
    tripId: string,
    routeName: string,
    stopId?: string,
  ): Promise<void> {
    const destinations = await this.database.db
      .select({
        userId: bookings.userId,
        bookingId: bookings.id,
        stopName: stops.name,
      })
      .from(bookings)
      .innerJoin(stops, eq(stops.id, bookings.toStopId))
      .leftJoin(
        tripStopArrivals,
        and(
          eq(tripStopArrivals.tripId, bookings.tripId),
          eq(tripStopArrivals.stopId, bookings.toStopId),
        ),
      )
      .where(
        and(
          eq(bookings.tripId, tripId),
          eq(bookings.status, 'confirmed'),
          stopId ? eq(bookings.toStopId, stopId) : isNull(tripStopArrivals.stopId),
        ),
      );
    for (const destination of destinations) {
      this.notifications.send({
        kind: 'trip_arrived',
        userIds: [destination.userId],
        app: 'passenger',
        reference: { key: 'bookingId', id: destination.bookingId },
        text: (m) => m.tripArrived(routeName, destination.stopName),
      });
    }
  }

  /**
   * "Sale con retraso" (ADR-142): the dispatcher says a departure leaves `minutes` late (or on
   * time again with 0). Each ticket holder is told by notification and sees it in the booking.
   */
  async setDelay(
    access: OrganizationAccess,
    input: SetDepartureDelayRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<SetDepartureDelayResult> {
    if (!Number.isInteger(input.minutes) || input.minutes < 0 || input.minutes > 240) {
      throw invalid('Delay must be 0 or between 5 and 240 minutes');
    }
    if (input.minutes > 0 && input.minutes < 5)
      throw invalid('Delay must be 0 or at least 5 minutes');
    const reason = input.reason?.trim() || null;
    if (reason && reason.length > 200) throw invalid('Explain in up to 200 characters');
    const [trip] = await this.database.db
      .select({
        id: trips.id,
        status: trips.status,
        departsAt: trips.departsAt,
        departedAt: trips.departedAt,
        routeName: routes.name,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(and(eq(trips.id, input.tripId), eq(trips.organizationId, access.organization.id)));
    if (!trip) throw tripNotFound();
    if (trip.status !== 'scheduled' || trip.departedAt) {
      throw conflict('The departure already left or was cancelled');
    }
    const now = new Date();
    const late = input.minutes > 0;
    await this.database.db
      .update(trips)
      .set({
        delayMinutes: late ? input.minutes : null,
        delayReason: late ? reason : null,
        delayedAt: late ? now : null,
      })
      .where(eq(trips.id, trip.id));
    await this.audit.record({
      action: late ? 'trip.delayed' : 'trip.delay_cleared',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: trip.id,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, minutes: input.minutes },
    });
    const holders = await this.database.db
      .select({ userId: bookings.userId, bookingId: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.tripId, trip.id), eq(bookings.status, 'confirmed')));
    const byUser = new Map(holders.map((h) => [h.userId, h.bookingId]));
    for (const [userId, bookingId] of byUser) {
      this.notifications.send({
        kind: 'trip_delayed',
        userIds: [userId],
        app: 'passenger',
        reference: { key: 'bookingId', id: bookingId },
        text: (m, locale) =>
          m.tripDelayed(
            trip.routeName,
            departureText(trip.departsAt, locale),
            input.minutes,
            late ? reason : null,
          ),
      });
    }
    // Passengers who change vehicles after this one and may now miss the next (ADR-201).
    await this.connections.notifyDelay(trip.id, input.minutes);
    return {
      delay: late ? { minutes: input.minutes, reason, at: now.toISOString() } : null,
      notified: byUser.size,
    };
  }

  /**
   * "Sin servicio" (ADR-058): the line says a route is not running (`reason`) or runs again
   * (`null`). While it lasts new bookings are refused; when it is set, every passenger with a held
   * or paid ticket still valid on this route gets a notice.
   */
  async setServiceNotice(
    access: OrganizationAccess,
    input: SetServiceNoticeRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<SetServiceNoticeResult> {
    const [route] = await this.database.db
      .select({ id: routes.id, name: routes.name, status: routes.status })
      .from(routes)
      .where(and(eq(routes.id, input.routeId), eq(routes.organizationId, access.organization.id)));
    if (!route) throw new ApiException('NOT_FOUND', 'Route not found', HttpStatus.NOT_FOUND);
    const reason = input.reason?.trim() || null;
    if (input.reason !== null && (!reason || reason.length < 5 || reason.length > 200)) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Explain why in 5 to 200 characters',
        HttpStatus.BAD_REQUEST,
      );
    }
    const now = new Date();
    const [updated] = await this.database.db
      .update(routes)
      .set({ serviceNoticeReason: reason, serviceNoticeAt: reason ? now : null })
      .where(eq(routes.id, route.id))
      .returning({ at: routes.serviceNoticeAt });
    await this.audit.record({
      action: reason ? 'route.service_suspended' : 'route.service_resumed',
      actorUserId: actor.user.id,
      targetType: 'route',
      targetId: route.id,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, reason: reason ?? undefined },
    });
    let notified = 0;
    // The route runs again: those who asked to be told (ADR-131).
    if (!reason) notified = await this.waitlist.routeResumed(route.id, route.name);
    if (reason) {
      // One notice per passenger account, opening one of its bookings still valid on this route.
      const holders = await this.database.db
        .select({ userId: bookings.userId, bookingId: bookings.id })
        .from(bookings)
        .innerJoin(trips, eq(trips.id, bookings.tripId))
        .where(
          and(
            eq(trips.routeId, route.id),
            inArray(bookings.status, ['held', 'confirmed']),
            gt(bookings.arrivesAt, now),
          ),
        );
      const byUser = new Map(holders.map((h) => [h.userId, h.bookingId]));
      notified = byUser.size;
      for (const [userId, bookingId] of byUser) {
        this.notifications.send({
          kind: 'service_suspended',
          userIds: [userId],
          app: 'passenger',
          reference: { key: 'bookingId', id: bookingId },
          text: (m) => m.serviceSuspended(route.name, reason),
        });
      }
    }
    return {
      serviceNotice: reason && updated?.at ? { reason, since: updated.at.toISOString() } : null,
      notified,
    };
  }

  /** Routes where the user drives and the company lets drivers publish departures (ADR-056). */
  async driverRoutes(userId: string): Promise<DriverRouteOption[]> {
    const rows = await this.database.db
      .select({
        id: routes.id,
        name: routes.name,
        organization: {
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
          operatedByPlatform: organizations.operatedByPlatform,
        },
      })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.organizationId, routes.organizationId),
          eq(memberships.userId, userId),
          inArray(memberships.role, rolesWith('trips.drive')),
        ),
      )
      .where(
        and(
          eq(routes.driverDepartures, true),
          eq(routes.status, 'active'),
          isNull(routes.serviceNoticeAt),
          eq(organizations.status, 'active'),
        ),
      )
      .orderBy(asc(routes.name));
    if (!rows.length) return [];
    const ends = await this.database.db
      .select({ routeId: routeStops.routeId, stopId: routeStops.stopId })
      .from(routeStops)
      .where(
        inArray(
          routeStops.routeId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(asc(routeStops.routeId), asc(routeStops.sequence));
    const summaries = await this.stops.summaries(ends.map((e) => e.stopId));
    return rows.map((row) => {
      const stopIds = ends.filter((e) => e.routeId === row.id).map((e) => e.stopId);
      return {
        id: row.id,
        name: row.name,
        organization: {
          id: row.organization.id,
          name: row.organization.tradeName ?? row.organization.legalName,
        },
        scheduling: row.organization.operatedByPlatform,
        from: summaries.get(stopIds[0]!)!,
        to: summaries.get(stopIds[stopIds.length - 1]!)!,
      };
    });
  }

  /**
   * "Voy saliendo" (ADR-056): the driver publishes a departure today on a route that allows it,
   * from now to a few hours ahead, with the seats they offer. It is a one-day schedule with its
   * trip already created and assigned to the driver (and to their own vehicle, if they have one
   * in that organization); passengers find and book it like any other.
   */
  async publishDeparture(
    actor: Authenticated,
    input: PublishDepartureRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<DriverTrip> {
    const route = (await this.driverRoutes(actor.user.id)).find((r) => r.id === input.routeId);
    if (!route) {
      throw new ApiException('NOT_FOUND', 'Route not found', HttpStatus.NOT_FOUND);
    }
    if (
      !Number.isInteger(input.seats) ||
      input.seats < 1 ||
      input.seats > DRIVER_DEPARTURE_MAX_SEATS
    ) {
      throw new ApiException(
        'VALIDATION_FAILED',
        `Offer between 1 and ${DRIVER_DEPARTURE_MAX_SEATS} seats`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const today = todayInVenezuela(now);
    if (input.serviceDate && input.serviceDate !== today) {
      return this.scheduleDeparture(actor, route, input as ScheduledInput, meta, now);
    }
    const departsAt = new Date(`${today}T${input.departureTime}:00${NETWORK_UTC_OFFSET}`);
    const late = +departsAt < +now - 5 * 60_000;
    const far = +departsAt > +now + DRIVER_DEPARTURE_AHEAD_HOURS * 3_600_000;
    if (Number.isNaN(+departsAt) || late || far) {
      throw new ApiException(
        'VALIDATION_FAILED',
        `Choose a time from now to ${DRIVER_DEPARTURE_AHEAD_HOURS} hours ahead, today`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(
        and(
          eq(vehicles.organizationId, route.organization.id),
          eq(vehicles.ownerUserId, actor.user.id),
          eq(vehicles.active, true),
          eq(vehicles.availability, 'available'),
        ),
      )
      .limit(1);
    const tripId = await this.database.db.transaction(async (tx) => {
      const [schedule] = await tx
        .insert(routeSchedules)
        .values({
          routeId: route.id,
          departureTime: input.departureTime,
          daysOfWeek: [new Date(`${today}T12:00:00Z`).getUTCDay()],
          validFrom: today,
          validUntil: today,
          serviceClass: 'standard',
          seats: input.seats,
          publishedByUserId: actor.user.id,
        })
        .returning();
      const [trip] = await tx
        .insert(trips)
        .values({
          scheduleId: schedule!.id,
          routeId: route.id,
          organizationId: route.organization.id,
          serviceDate: today,
          departsAt,
          capacity: input.seats,
          driverUserId: actor.user.id,
          vehicleId: vehicle?.id ?? null,
          confirmedAt: now,
          confirmedByUserId: actor.user.id,
        })
        .returning({ id: trips.id });
      return trip!.id;
    });
    await this.audit.record({
      action: 'trip.published_by_driver',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
      metadata: { organizationId: route.organization.id, routeId: route.id, seats: input.seats },
    });
    const [trip] = await this.toDriverTrips(
      await this.drivenTrips(actor.user.id, null, tripId),
      null,
    );
    return trip!;
  }

  /**
   * A departure to a locality the driver proposed and VTP has not decided yet (ADR-322). The
   * proposal gets a provisional stop (active, marked «por confirmar») and a one-off route from the
   * chosen origin to it, sold at the price the driver sets, so passengers can find and book it
   * now. VTP's decision then settles it: approval turns the stop into the real one, a merge or a
   * rejection stops new sales there (a rejection also cancels the departures, see `settle`).
   */
  async publishProvisionalDeparture(
    actor: Authenticated,
    input: PublishProvisionalDepartureRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<DriverTrip> {
    const invalid = (message: string) =>
      new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
    if (
      !Number.isInteger(input.seats) ||
      input.seats < 1 ||
      input.seats > DRIVER_DEPARTURE_MAX_SEATS
    ) {
      throw invalid(`Offer between 1 and ${DRIVER_DEPARTURE_MAX_SEATS} seats`);
    }
    const price = Number(input.price);
    if (
      !/^\d+(\.\d{1,2})?$/.test(input.price) ||
      !(price > 0) ||
      price > PROVISIONAL_MAX_PRICE_USD
    ) {
      throw invalid(`Set a price per seat between 0.01 and ${PROVISIONAL_MAX_PRICE_USD} USD`);
    }
    const today = todayInVenezuela(now);
    const last = new Date(
      new Date(`${today}T12:00:00Z`).getTime() + (DRIVER_CLAIM_AHEAD_DAYS - 1) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < today || input.date > last) {
      throw invalid('Choose today or one of the next days');
    }
    const departsAt = new Date(`${input.date}T${input.departureTime}:00${NETWORK_UTC_OFFSET}`);
    if (Number.isNaN(+departsAt) || +departsAt < +now - 5 * 60_000) {
      throw invalid('Choose a time that has not passed');
    }
    const [proposal] = await this.database.db
      .select()
      .from(stopProposals)
      .where(
        and(eq(stopProposals.id, input.proposalId), eq(stopProposals.proposedBy, actor.user.id)),
      );
    if (!proposal) throw new ApiException('NOT_FOUND', 'Proposal not found', HttpStatus.NOT_FOUND);
    if (proposal.status !== 'pending') {
      throw ApiException.conflict('VTP already answered that locality', 'STOP_PROPOSAL_DECIDED');
    }
    const [origin] = await this.database.db
      .select()
      .from(stops)
      .where(and(eq(stops.id, input.originStopId), eq(stops.active, true)));
    if (!origin?.location) throw invalid('Choose the stop the car leaves from');
    // The driver's line: an active taxi line they drive for, the platform's own first.
    const [line] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .innerJoin(
        memberships,
        and(
          eq(memberships.organizationId, organizations.id),
          eq(memberships.userId, actor.user.id),
          inArray(memberships.role, rolesWith('trips.drive')),
        ),
      )
      .where(and(eq(organizations.status, 'active'), eq(organizations.type, 'taxi_line')))
      .orderBy(desc(organizations.operatedByPlatform))
      .limit(1);
    if (!line) {
      throw ApiException.conflict(
        'Only drivers of a taxi line publish interurban departures',
        'ORGANIZATION_TYPE_NOT_ALLOWED',
      );
    }
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(
        and(
          eq(vehicles.organizationId, line.id),
          eq(vehicles.ownerUserId, actor.user.id),
          eq(vehicles.active, true),
          eq(vehicles.availability, 'available'),
        ),
      )
      .limit(1);
    const km = distanceKm(origin.location, proposal.location);
    // About 45 km/h on average, at least a quarter of an hour.
    const minutes = Math.max(15, Math.round((km / 45) * 60));
    const tripId = await this.database.db.transaction(async (tx) => {
      // One provisional stop per proposal: a second departure reuses it.
      let stopId = proposal.stopId;
      if (!stopId) {
        const [stop] = await tx
          .insert(stops)
          .values({
            kind: 'stop',
            name: proposal.name,
            city: proposal.city,
            state: proposal.state,
            address: proposal.address,
            location: proposal.location,
            provisional: true,
          })
          .returning({ id: stops.id });
        stopId = stop!.id;
        await tx.update(stopProposals).set({ stopId }).where(eq(stopProposals.id, proposal.id));
      }
      const [route] = await tx
        .insert(routes)
        .values({
          organizationId: line.id,
          name: `${origin.name} → ${proposal.name} (por confirmar)`,
          mode: 'car',
          status: 'active',
          scope: 'interurban',
          distanceKm: String(Math.max(0.1, Math.round(km * 10) / 10)),
          createdBy: actor.user.id,
        })
        .returning({ id: routes.id });
      await tx.insert(routeStops).values([
        { routeId: route!.id, stopId: origin.id, sequence: 0, minutesFromOrigin: 0 },
        { routeId: route!.id, stopId, sequence: 1, minutesFromOrigin: minutes },
      ]);
      await tx.insert(routeFares).values({
        routeId: route!.id,
        fromStopId: origin.id,
        toStopId: stopId,
        amount: price.toFixed(2),
        currency: 'USD',
      });
      const [schedule] = await tx
        .insert(routeSchedules)
        .values({
          routeId: route!.id,
          departureTime: input.departureTime,
          daysOfWeek: [new Date(`${input.date}T12:00:00Z`).getUTCDay()],
          validFrom: input.date,
          validUntil: input.date,
          serviceClass: 'standard',
          seats: input.seats,
          publishedByUserId: actor.user.id,
        })
        .returning();
      const [trip] = await tx
        .insert(trips)
        .values({
          scheduleId: schedule!.id,
          routeId: route!.id,
          organizationId: line.id,
          serviceDate: input.date,
          departsAt,
          capacity: input.seats,
          driverUserId: actor.user.id,
          vehicleId: vehicle?.id ?? null,
          confirmedAt: now,
          confirmedByUserId: actor.user.id,
        })
        .returning({ id: trips.id });
      return trip!.id;
    });
    await this.audit.record({
      action: 'trip.published_provisional',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
      metadata: { organizationId: line.id, proposalId: proposal.id, seats: input.seats },
    });
    const [trip] = await this.toDriverTrips(
      await this.drivenTrips(actor.user.id, null, tripId),
      null,
    );
    return trip!;
  }

  /**
   * VTP decided the locality behind a provisional stop (ADR-322). Approved: the stop is already
   * the real one (the proposals service renamed and zoned it), nothing to do. Merged: no new sales
   * to the duplicate; trips already published keep running, their passengers hold valid tickets.
   * Rejected: the upcoming departures there are cancelled, which releases held seats, refunds the
   * paid ones and tells the passengers.
   */
  async settleProvisional(
    stopId: string,
    outcome: 'approved' | 'merged' | 'rejected',
    reason: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    if (outcome === 'approved') return;
    await this.database.db.update(stops).set({ active: false }).where(eq(stops.id, stopId));
    if (outcome === 'merged') return;
    const upcoming = await this.database.db
      .select({
        organizationId: trips.organizationId,
        scheduleId: trips.scheduleId,
        serviceDate: trips.serviceDate,
      })
      .from(trips)
      .innerJoin(routeStops, eq(routeStops.routeId, trips.routeId))
      .where(
        and(
          eq(routeStops.stopId, stopId),
          eq(trips.status, 'scheduled'),
          isNull(trips.departedAt),
          gt(trips.departsAt, new Date()),
        ),
      );
    for (const trip of upcoming) {
      try {
        await this.bookings.cancelDeparture(
          trip.organizationId,
          { scheduleId: trip.scheduleId, serviceDate: trip.serviceDate, reason },
          actor,
          meta,
        );
      } catch {
        // Already cancelled or left meanwhile: nothing more to undo.
      }
    }
  }

  /**
   * An independent driver schedules a departure on a later day (ADR-323): the same one-day
   * schedule as "Voy saliendo", but assigned through the dispatcher's checks (RCV valid that day,
   * seat map, overlaps), with the driver's own vehicle and the route's fares. Only on the line
   * the platform runs, and at most `DRIVER_SCHEDULED_MAX_OPEN` at once.
   */
  private async scheduleDeparture(
    actor: Authenticated,
    route: DriverRouteOption,
    input: ScheduledInput,
    meta: RequestMeta,
    now: Date,
  ): Promise<DriverTrip> {
    const today = todayInVenezuela(now);
    if (
      input.serviceDate < today ||
      input.serviceDate > addDays(today, DRIVER_SCHEDULED_AHEAD_DAYS)
    ) {
      throw invalid(`Choose a day from tomorrow to ${DRIVER_SCHEDULED_AHEAD_DAYS} days ahead`);
    }
    const line = (await this.independentLines(actor.user.id)).find(
      (l) => l.organization.id === route.organization.id,
    );
    if (!line) {
      throw conflict(
        'Only independent drivers can schedule departures',
        'SCHEDULED_DEPARTURE_NOT_ALLOWED',
      );
    }
    const [routeRow] = await this.database.db
      .select({ mode: routes.mode })
      .from(routes)
      .where(eq(routes.id, route.id));
    const vehicle = await this.ownVehicle(route.organization.id, actor.user.id, routeRow!.mode);
    if (!vehicle) throw conflict('You need your own vehicle of this kind', 'NO_VEHICLE_FOR_ROUTE');
    const [open] = await this.database.db
      .select({ n: sql<number>`count(*)::int` })
      .from(trips)
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .where(
        and(
          eq(trips.driverUserId, actor.user.id),
          eq(trips.status, 'scheduled'),
          isNull(trips.departedAt),
          eq(routeSchedules.publishedByUserId, actor.user.id),
          gt(trips.serviceDate, today),
        ),
      );
    if ((open?.n ?? 0) >= DRIVER_SCHEDULED_MAX_OPEN) {
      throw conflict(
        `You can have at most ${DRIVER_SCHEDULED_MAX_OPEN} scheduled departures`,
        'SCHEDULED_DEPARTURE_LIMIT',
      );
    }
    const [schedule] = await this.database.db
      .insert(routeSchedules)
      .values({
        routeId: route.id,
        departureTime: input.departureTime,
        daysOfWeek: [new Date(`${input.serviceDate}T12:00:00Z`).getUTCDay()],
        validFrom: input.serviceDate,
        validUntil: input.serviceDate,
        serviceClass: 'standard',
        seats: input.seats,
        publishedByUserId: actor.user.id,
      })
      .returning();
    let tripId: string;
    try {
      const departure = await this.assign(
        line,
        {
          scheduleId: schedule!.id,
          serviceDate: input.serviceDate,
          vehicleId: vehicle.id,
          driverUserId: actor.user.id,
        },
        actor,
        meta,
        { onlyIfFree: true },
      );
      tripId = departure.tripId!;
    } catch (error) {
      // Nothing was sold: no half-made schedule is left behind.
      await this.database.db.delete(trips).where(eq(trips.scheduleId, schedule!.id));
      await this.database.db.delete(routeSchedules).where(eq(routeSchedules.id, schedule!.id));
      throw error;
    }
    // Scheduling is the driver's own confirmation: passengers may book it right away.
    await this.database.db
      .update(trips)
      .set({ confirmedAt: now, confirmedByUserId: actor.user.id })
      .where(eq(trips.id, tripId));
    await this.audit.record({
      action: 'trip.published_by_driver',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
      metadata: {
        organizationId: route.organization.id,
        routeId: route.id,
        seats: input.seats,
        scheduledFor: input.serviceDate,
      },
    });
    const [trip] = await this.toDriverTrips(
      await this.drivenTrips(actor.user.id, null, tripId),
      null,
    );
    return trip!;
  }

  /** The driver cancels a departure they published, before it leaves (ADR-323). */
  async cancelOwnDeparture(actor: Authenticated, tripId: string, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db
      .select({ trip: trips, publishedBy: routeSchedules.publishedByUserId })
      .from(trips)
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .where(and(eq(trips.id, tripId), eq(trips.driverUserId, actor.user.id)));
    if (!row || row.publishedBy !== actor.user.id) throw tripNotFound();
    if (row.trip.departedAt) throw conflict('This trip already left', 'DEPARTURE_NOT_OPEN');
    await this.bookings.cancelDeparture(
      row.trip.organizationId,
      {
        scheduleId: row.trip.scheduleId,
        serviceDate: row.trip.serviceDate,
        reason: 'El conductor canceló esta salida',
      },
      actor,
      meta,
    );
  }

  /** Lines the platform runs where the user drives (independent drivers, ADR-039). */
  private async independentLines(userId: string) {
    return this.database.db
      .select({ organization: organizations, membership: memberships })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(
        and(
          eq(memberships.userId, userId),
          inArray(memberships.role, DRIVING_ROLES),
          eq(organizations.operatedByPlatform, true),
          eq(organizations.status, 'active'),
        ),
      );
  }

  /** The user's own active, available vehicle of `mode` in the organization. */
  private async ownVehicle(organizationId: string, userId: string, mode: string) {
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
      .from(vehicles)
      .where(
        and(
          eq(vehicles.organizationId, organizationId),
          eq(vehicles.ownerUserId, userId),
          eq(vehicles.active, true),
          eq(vehicles.availability, 'available'),
          eq(vehicles.mode, mode as never),
        ),
      )
      .orderBy(asc(vehicles.plate))
      .limit(1);
    return vehicle ?? null;
  }

  /**
   * Departures with no driver on the lines the platform runs, from now to
   * `DRIVER_CLAIM_AHEAD_DAYS` days ahead, that an independent driver may take (ADR-205).
   */
  async openDepartures(userId: string, now = new Date()): Promise<OpenDeparture[]> {
    const lines = await this.independentLines(userId);
    const result: OpenDeparture[] = [];
    for (const { organization } of lines) {
      for (let day = 0; day < DRIVER_CLAIM_AHEAD_DAYS + 1; day++) {
        const date = todayInVenezuela(new Date(+now + day * 86_400_000));
        const board = await this.board(organization.id, date);
        const free = board.departures.filter(
          (d) => !d.driver && !d.cancellation && !d.departedAt && +new Date(d.departsAt) > +now,
        );
        if (!free.length) continue;
        const ends = await this.routeEnds(free.map((d) => d.route.id));
        const summaries = await this.stops.summaries(
          [...ends.values()].flatMap((e) => [e.firstStopId, e.lastStopId]),
        );
        const mine = new Map<string, OpenDeparture['vehicle']>();
        for (const departure of free) {
          const end = ends.get(departure.route.id);
          if (!end) continue;
          if (!mine.has(departure.mode)) {
            mine.set(
              departure.mode,
              await this.ownVehicle(organization.id, userId, departure.mode),
            );
          }
          result.push({
            scheduleId: departure.scheduleId,
            serviceDate: departure.serviceDate,
            route: departure.route,
            organization: {
              id: organization.id,
              name: organization.tradeName ?? organization.legalName,
            },
            from: summaries.get(end.firstStopId)!,
            to: summaries.get(end.lastStopId)!,
            mode: departure.mode,
            departsAt: departure.departsAt,
            arrivesAt: departure.arrivesAt,
            seats: departure.capacity,
            vehicle: mine.get(departure.mode) ?? null,
          });
        }
      }
    }
    return result.sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  }

  /**
   * An independent driver takes a free departure of the platform's line with their own vehicle
   * (ADR-205). The same checks as dispatch assigning it (insurance, seat map, overlaps) apply;
   * if two drivers ask at once, the first wins.
   */
  async claimDeparture(
    actor: Authenticated,
    input: ClaimDepartureRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<DriverTrip> {
    const open = (await this.openDepartures(actor.user.id, now)).find(
      (d) => d.scheduleId === input.scheduleId && d.serviceDate === input.serviceDate,
    );
    if (!open) throw conflict('This departure can no longer be taken', 'DEPARTURE_NOT_OPEN');
    if (!open.vehicle) {
      throw conflict('You need your own vehicle of this kind', 'NO_VEHICLE_FOR_ROUTE');
    }
    const line = (await this.independentLines(actor.user.id)).find(
      (l) => l.organization.id === open.organization.id,
    )!;
    const departure = await this.assign(
      line,
      {
        scheduleId: input.scheduleId,
        serviceDate: input.serviceDate,
        vehicleId: open.vehicle.id,
        driverUserId: actor.user.id,
      },
      actor,
      meta,
      { onlyIfFree: true },
    );
    // Taking it is the driver's own confirmation: passengers may book it right away (ADR-205).
    await this.database.db
      .update(trips)
      .set({ confirmedAt: now, confirmedByUserId: actor.user.id })
      .where(eq(trips.id, departure.tripId!));
    await this.audit.record({
      action: 'trip.claimed_by_driver',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: departure.tripId!,
      ip: meta.ip,
      metadata: { organizationId: open.organization.id, scheduleId: input.scheduleId },
    });
    const [trip] = await this.toDriverTrips(
      await this.drivenTrips(actor.user.id, null, departure.tripId!),
      null,
    );
    return trip!;
  }

  /** The driver gives back a departure they took, if it has not left yet (ADR-205). */
  async releaseDeparture(actor: Authenticated, tripId: string, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db
      .select({
        trip: trips,
        platform: organizations.operatedByPlatform,
      })
      .from(trips)
      .innerJoin(organizations, eq(organizations.id, trips.organizationId))
      .where(and(eq(trips.id, tripId), eq(trips.driverUserId, actor.user.id)));
    if (!row || !row.platform) throw tripNotFound();
    if (row.trip.departedAt) {
      throw conflict('This trip already left', 'DEPARTURE_NOT_OPEN');
    }
    await this.database.db
      .update(trips)
      .set({ driverUserId: null, vehicleId: null, confirmedAt: null, confirmedByUserId: null })
      .where(and(eq(trips.id, tripId), isNull(trips.departedAt)));
    await this.audit.record({
      action: 'trip.released_by_driver',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: tripId,
      ip: meta.ip,
    });
    await this.warnDispatchOfRelease(row.trip, actor.user.id);
  }

  /**
   * A departure given back that already has passengers needs another driver soon: tell the
   * line's owners, admins and dispatchers (ADR-205).
   */
  private async warnDispatchOfRelease(
    trip: {
      id: string;
      organizationId: string;
      routeId: string;
      serviceDate: string;
      scheduleId: string;
    },
    driverUserId: string,
  ): Promise<void> {
    const [held] = await this.database.db
      .select({ passengers: sql<number>`count(${bookingPassengers.id})::int` })
      .from(bookingPassengers)
      .innerJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
      .where(
        and(
          eq(bookings.tripId, trip.id),
          inArray(bookings.status, ['held', 'confirmed']),
          eq(bookingPassengers.kind, 'person'),
        ),
      );
    if (!held?.passengers) return;
    const [schedule] = await this.database.db
      .select({ time: routeSchedules.departureTime, route: routes.name })
      .from(routeSchedules)
      .innerJoin(routes, eq(routes.id, routeSchedules.routeId))
      .where(eq(routeSchedules.id, trip.scheduleId));
    const people = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, trip.organizationId),
          inArray(memberships.role, ['owner', 'admin', 'dispatcher']),
          ne(memberships.userId, driverUserId),
        ),
      );
    if (!people.length) return;
    const route = schedule?.route ?? '';
    const when = `${trip.serviceDate} ${schedule?.time ?? ''}`.trim();
    this.notifications.send({
      kind: 'departure_released',
      userIds: [...new Set(people.map((p) => p.userId))],
      app: 'transport',
      email: false,
      reference: { key: 'organizationId', id: trip.organizationId },
      text: (m) => m.departureReleased(route, when, held.passengers),
    });
  }

  /** Trips assigned to the user, while they are still a driving member of the organization. */
  async driving(userId: string, now = new Date()): Promise<DriverTrip[]> {
    const rows = await this.drivenTrips(userId, now);
    return this.toDriverTrips(rows, now);
  }

  async driverManifest(userId: string, tripId: string): Promise<DriverManifest> {
    const rows = await this.drivenTrips(userId, null, tripId);
    const [trip] = await this.toDriverTrips(rows, null);
    if (!trip) throw tripNotFound();
    const manifest = await this.bookings.manifest(trip.organization.id, tripId);
    return {
      ...trip,
      emptySeatsPaid: manifest.emptySeatsPaid,
      stops: await this.tripStops(trip.route.id, tripId),
      // Drivers see who boards and alights where; documents stay with the inspectors.
      passengers: manifest.passengers.map((p) => ({
        seatNumber: p.seatNumber,
        firstName: p.firstName,
        lastName: p.lastName,
        bookingStatus: p.bookingStatus,
        from: p.from,
        to: p.to,
        boardedAt: p.boardedAt,
        pickup: p.pickup,
        minor: p.minor,
        minorAuthorized: p.minorAuthorized,
      })),
    };
  }

  /** The route's stops in order, with when the driver said "Llegué" at each (ADR-052). */
  private async tripStops(routeId: string, tripId: string): Promise<DriverManifest['stops']> {
    const ordered = await this.database.db
      .select({ stopId: routeStops.stopId })
      .from(routeStops)
      .where(eq(routeStops.routeId, routeId))
      .orderBy(asc(routeStops.sequence));
    const arrivals = await this.database.db
      .select({ stopId: tripStopArrivals.stopId, arrivedAt: tripStopArrivals.arrivedAt })
      .from(tripStopArrivals)
      .where(eq(tripStopArrivals.tripId, tripId));
    const summaries = await this.stops.summaries(ordered.map((s) => s.stopId));
    return ordered.map(({ stopId }) => ({
      ...summaries.get(stopId)!,
      arrivedAt: arrivals.find((a) => a.stopId === stopId)?.arrivedAt.toISOString() ?? null,
    }));
  }

  /**
   * The driver is at a stop (ADR-052): the passengers who board there, paid and not boarded yet,
   * are told the car waits {@link WAIT_AT_STOP_MINUTES} minutes. Said again, nobody is notified
   * twice; the answer is the trip's stops with when the driver arrived at each.
   */
  async arrivedAtStop(
    actor: Authenticated,
    tripId: string,
    stopId: string,
    meta: RequestMeta,
  ): Promise<DriverManifest['stops']> {
    const [row] = await this.drivenTrips(actor.user.id, null, tripId);
    if (!row) throw tripNotFound();
    const orderedStops = await this.database.db
      .select({ stopId: routeStops.stopId, sequence: routeStops.sequence })
      .from(routeStops)
      .where(eq(routeStops.routeId, row.trip.routeId))
      .orderBy(asc(routeStops.sequence));
    const stopIndex = orderedStops.findIndex((stop) => stop.stopId === stopId);
    if (stopIndex < 0) {
      throw new ApiException('NOT_FOUND', 'The stop is not on this route', HttpStatus.NOT_FOUND);
    }
    const transition = await this.database.db.transaction(async (tx) => {
      const [lockedTrip] = await tx
        .select({
          driverUserId: trips.driverUserId,
          status: trips.status,
          arrivedAt: trips.arrivedAt,
          confirmedAt: trips.confirmedAt,
        })
        .from(trips)
        .where(eq(trips.id, tripId))
        .for('update');
      if (
        !lockedTrip ||
        lockedTrip.driverUserId !== actor.user.id ||
        lockedTrip.status !== 'scheduled' ||
        lockedTrip.arrivedAt ||
        (this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') && !lockedTrip.confirmedAt)
      ) {
        throw tripNotFound();
      }
      const arrivals = await tx
        .select({ stopId: tripStopArrivals.stopId })
        .from(tripStopArrivals)
        .where(eq(tripStopArrivals.tripId, tripId));
      const arrivedStops = new Set(arrivals.map((arrival) => arrival.stopId));
      if (arrivedStops.has(stopId)) return null;
      const previousStops = orderedStops.slice(0, stopIndex);
      if (previousStops.some((stop) => !arrivedStops.has(stop.stopId))) {
        throw conflict('Mark the previous stop before this one', 'TRIP_WRONG_STEP');
      }
      const [arrival] = await tx
        .insert(tripStopArrivals)
        .values({ tripId, stopId, driverUserId: actor.user.id })
        .onConflictDoNothing()
        .returning({ stopId: tripStopArrivals.stopId });
      if (!arrival) return null;
      const now = new Date();
      const loaded = await tx
        .update(parcels)
        .set({ status: 'in_transit', loadedAt: now })
        .where(
          and(
            eq(parcels.tripId, tripId),
            eq(parcels.fromStopId, stopId),
            eq(parcels.status, 'registered'),
          ),
        )
        .returning({ id: parcels.id });
      const arrived = await tx
        .update(parcels)
        .set({ status: 'arrived', arrivedAt: now })
        .where(
          and(
            eq(parcels.tripId, tripId),
            eq(parcels.toStopId, stopId),
            eq(parcels.status, 'in_transit'),
          ),
        )
        .returning({ id: parcels.id });
      return { loaded, arrived };
    });
    if (transition) {
      await this.audit.record({
        action: 'trip.arrived_at_stop',
        actorUserId: actor.user.id,
        targetType: 'trip',
        targetId: tripId,
        ip: meta.ip,
        metadata: {
          stopId,
          parcelsLoaded: transition.loaded.length,
          parcelsArrived: transition.arrived.length,
        },
      });
      await Promise.all([
        ...transition.loaded.map(({ id }) =>
          this.audit.record({
            action: 'parcel.in_transit',
            actorUserId: actor.user.id,
            targetType: 'parcel',
            targetId: id,
            ip: meta.ip,
            metadata: { tripId, stopId, source: 'driver_stop_arrival' },
          }),
        ),
        ...transition.arrived.map(({ id }) =>
          this.audit.record({
            action: 'parcel.arrived',
            actorUserId: actor.user.id,
            targetType: 'parcel',
            targetId: id,
            ip: meta.ip,
            metadata: { tripId, stopId, source: 'driver_stop_arrival' },
          }),
        ),
      ]);
      await this.notifyDestinationArrivals(tripId, row.route.name, stopId);
      const waiting = await this.database.db
        .selectDistinct({ userId: bookings.userId, bookingId: bookings.id })
        .from(bookingPassengers)
        .innerJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
        .where(
          and(
            eq(bookingPassengers.tripId, tripId),
            eq(bookingPassengers.active, true),
            isNull(bookingPassengers.boardedAt),
            eq(bookingPassengers.kind, 'person'),
            eq(bookings.status, 'confirmed'),
            eq(bookings.fromStopId, stopId),
          ),
        );
      if (waiting.length) {
        const [stop] = [...(await this.stops.summaries([stopId])).values()];
        const [vehicle] = row.trip.vehicleId
          ? await this.database.db
              .select({ plate: vehicles.plate })
              .from(vehicles)
              .where(eq(vehicles.id, row.trip.vehicleId))
          : [];
        // One notice per passenger account, opening its booking.
        const byUser = new Map(waiting.map((w) => [w.userId, w.bookingId]));
        for (const [userId, bookingId] of byUser) {
          this.notifications.send({
            kind: 'driver_at_stop',
            userIds: [userId],
            app: 'passenger',
            reference: { key: 'bookingId', id: bookingId },
            text: (m) => m.driverAtStop(stop!.name, WAIT_AT_STOP_MINUTES, vehicle?.plate ?? null),
          });
        }
      }
    }
    return this.tripStops(row.trip.routeId, tripId);
  }

  /** Members whose role drives. */
  private async drivers(organizationId: string): Promise<TripDriver[]> {
    return this.database.db
      .select({ userId: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.organizationId, organizationId),
          inArray(memberships.role, DRIVING_ROLES),
        ),
      )
      .orderBy(asc(users.firstName), asc(users.lastName));
  }

  /**
   * Whether `column` = `id` on another scheduled trip overlapping `window`. A trip the driver
   * marked as arrived frees the vehicle and the driver from its real arrival, not the planned one.
   */
  private async busy(
    tx: Transaction,
    column: typeof trips.vehicleId | typeof trips.driverUserId,
    id: string,
    trip: TripRow,
    window: { start: Date; end: Date },
  ): Promise<boolean> {
    const others = await tx
      .select({ departsAt: trips.departsAt, routeId: trips.routeId, arrivedAt: trips.arrivedAt })
      .from(trips)
      .where(
        and(
          eq(column, id),
          ne(trips.id, trip.id),
          eq(trips.status, 'scheduled'),
          lt(trips.departsAt, window.end),
          gt(trips.departsAt, new Date(+window.start - MAX_MINUTES_FROM_ORIGIN * MINUTE_MS)),
        ),
      );
    if (!others.length) return false;
    const ends = await this.routeEnds(others.map((o) => o.routeId));
    return others.some(
      (o) =>
        +(o.arrivedAt ?? +o.departsAt + (ends.get(o.routeId)?.duration ?? 0) * MINUTE_MS) >
        +window.start,
    );
  }

  /** First and last stop of each route. */
  private async routeEnds(routeIds: string[]): Promise<Map<string, RouteEnds>> {
    const ids = [...new Set(routeIds)];
    if (!ids.length) return new Map();
    const rows = await this.database.db
      .select({
        routeId: routeStops.routeId,
        stopId: routeStops.stopId,
        minutes: routeStops.minutesFromOrigin,
      })
      .from(routeStops)
      .where(inArray(routeStops.routeId, ids))
      .orderBy(asc(routeStops.routeId), asc(routeStops.sequence));
    const ends = new Map<string, RouteEnds>();
    for (const row of rows) {
      const end = ends.get(row.routeId);
      if (end) Object.assign(end, { lastStopId: row.stopId, duration: row.minutes });
      else ends.set(row.routeId, { firstStopId: row.stopId, lastStopId: row.stopId, duration: 0 });
    }
    return ends;
  }

  /** Recent and upcoming trips the user drives (`now` null: any time, for one trip). */
  private drivenTrips(userId: string, now: Date | null, tripId?: string) {
    return this.database.db
      .select({
        trip: trips,
        route: { id: routes.id, name: routes.name },
        live: { map: routes.liveMap, sharing: routes.liveSharing, choice: tripPositions.sharing },
        serviceClass: routeSchedules.serviceClass,
        organization: {
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
          operatedByPlatform: organizations.operatedByPlatform,
        },
        vehicle: {
          id: vehicles.id,
          plate: vehicles.plate,
          label: vehicles.label,
          amenities: vehicles.amenities,
        },
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .innerJoin(organizations, eq(organizations.id, trips.organizationId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.organizationId, trips.organizationId),
          eq(memberships.userId, userId),
          inArray(memberships.role, DRIVING_ROLES),
        ),
      )
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .leftJoin(tripPositions, eq(tripPositions.tripId, trips.id))
      .where(
        and(
          eq(trips.driverUserId, userId),
          eq(trips.status, 'scheduled'),
          // A suspended company's trips do not run (organization-access.ts, OPERATIONAL).
          eq(organizations.status, 'active'),
          tripId ? eq(trips.id, tripId) : undefined,
          now
            ? gt(trips.departsAt, new Date(+now - MAX_MINUTES_FROM_ORIGIN * MINUTE_MS))
            : undefined,
        ),
      )
      .orderBy(asc(trips.departsAt))
      .limit(100);
  }

  private async toDriverTrips(
    rows: Awaited<ReturnType<DispatchService['drivenTrips']>>,
    now: Date | null,
  ): Promise<DriverTrip[]> {
    if (!rows.length) return [];
    const [ends, counts] = await Promise.all([
      this.routeEnds(rows.map((r) => r.route.id)),
      this.bookings.seatCounts(rows.map((r) => r.trip.id)),
    ]);
    const stops = await this.stops.summaries(
      [...ends.values()].flatMap((e) => [e.firstStopId, e.lastStopId]),
    );
    const minimums = new Map(
      (
        await this.database.db
          .select({
            id: routeSchedules.id,
            min: routeSchedules.minPassengers,
            publishedBy: routeSchedules.publishedByUserId,
          })
          .from(routeSchedules)
          .where(inArray(routeSchedules.id, [...new Set(rows.map((r) => r.trip.scheduleId))]))
      ).map((s) => [s.id, s]),
    );
    return rows.flatMap((row) => {
      const end = ends.get(row.route.id);
      if (!end) return [];
      const arrival = new Date(+row.trip.departsAt + end.duration * MINUTE_MS);
      if (now && +arrival + DRIVER_GRACE_MS < +now) return [];
      const {
        vehicle: _vehicle,
        driver: _driver,
        ...trip
      } = summary({ ...row, driver: null }, counts);
      return [
        {
          ...trip,
          organization: row.organization,
          departsAt: toNetworkIso(row.trip.departsAt),
          arrivesAt: toNetworkIso(arrival),
          from: stops.get(end.firstStopId)!,
          to: stops.get(end.lastStopId)!,
          vehicle: row.vehicle,
          fillToDepart: fillToDepartOf(
            minimums.get(row.trip.scheduleId)?.min ?? null,
            trip.soldSeats,
          ),
          ownDeparture:
            row.trip.driverUserId !== null &&
            minimums.get(row.trip.scheduleId)?.publishedBy === row.trip.driverUserId,
          live: {
            map: row.live.map as LiveMapVisibility,
            sharing:
              row.live.map !== 'off' &&
              sharingNow(row.live.choice, row.live.sharing as LiveSharing),
          },
        },
      ];
    });
  }
}

type ScheduledInput = PublishDepartureRequest & { serviceDate: string };

function assertDate(date: string, pastDays: number) {
  if (!isCalendarDate(date)) throw invalid('date is not a valid date');
  const today = todayInVenezuela();
  if (date < addDays(today, -pastDays) || date > addDays(today, AHEAD_DAYS)) {
    throw invalid(`Choose a date between ${pastDays} days ago and ${AHEAD_DAYS} days ahead`);
  }
}

/** Local ISO timestamp `minutes` after another one. */
function later(localIso: string, minutes: number): string {
  return toNetworkIso(new Date(Date.parse(localIso) + minutes * MINUTE_MS));
}

/** Great-circle distance in kilometers between two stored points. */
function distanceKm(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.y - a.y) / 2) ** 2 +
    Math.cos(rad(a.y)) * Math.cos(rad(b.y)) * Math.sin(rad(b.x - a.x) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
