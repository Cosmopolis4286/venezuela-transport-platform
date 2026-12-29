import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  RouteScope,
  ServiceNotice,
  StopSummary,
  TransportMode,
  TripAvailability,
} from '@vtp/shared-types';
import { normalizeAmenities, refundTiersForScope } from '@vtp/shared-types';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
import { seatLayouts, vehicles } from '../fleet/fleet.schema.js';
import {
  hasLeft,
  runShiftMs,
  occurrenceOnServiceDate,
  scheduleCapacity,
  type Occurrence,
} from '../network/departures.js';
import { isClosed } from '../network/closures.js';
import { serviceNoticeOf } from '../network/routes.service.js';
import {
  routeFares,
  routes,
  routeSchedules,
  routeStops,
  type RouteScheduleRow,
} from '../network/network.schema.js';
import { StopsService } from '../network/stops.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import {
  bookingPassengers,
  bookings,
  trips,
  type TripLayout,
  type TripRow,
} from './bookings.schema.js';
import { commissionFor, policyFor } from '../settlements/ledger.js';
import { emptySeatsOfferFor } from './empty-seats.js';
import { occupiesSeat, overlapsSegment, picksOfOthers } from './occupancy.js';

/** Everything needed to show or book one departure between two stops. */
export interface DepartureContext {
  schedule: RouteScheduleRow;
  route: {
    id: string;
    name: string;
    mode: TransportMode;
    scope: RouteScope;
    /** Extra per passenger to be picked up at the door (ADR-054); null: not offered. */
    doorPickupSurcharge: string | null;
    /** The line says the route is not running (ADR-058). */
    serviceNotice: ServiceNotice | null;
  };
  operator: TripAvailability['operator'];
  from: StopSummary;
  to: StopSummary;
  occurrence: Occurrence;
  fare: TripAvailability['fare'];
  /** Current seat map of the schedule (a trip keeps its own snapshot once created). */
  layout: TripLayout | null;
  /**
   * How far the real run is from the schedule (ADR-184): a delay the dispatcher announced, or the
   * real departure time once the driver marked it. Selling stops when the vehicle really leaves
   * this stop, not when the schedule says so.
   */
  shiftMs: number;
  delayMinutes: number | null;
  /** Order of the boarding and alighting stops on the route: the seat is taken only between them. */
  fromSequence: number;
  toSequence: number;
}

const unavailable = () =>
  new ApiException('NOT_FOUND', 'This departure is not available', HttpStatus.NOT_FOUND);

@Injectable()
export class TripsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stops: StopsService,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Resolves a published departure: active schedule on an active route of an active organization,
   * running on `serviceDate`, with `from` before `to`. Anything else is 404.
   */
  async resolve(
    scheduleId: string,
    serviceDate: string,
    fromStopId: string,
    toStopId: string,
  ): Promise<DepartureContext> {
    const [row] = await this.database.db
      .select({
        schedule: routeSchedules,
        route: {
          id: routes.id,
          name: routes.name,
          status: routes.status,
          mode: routes.mode,
          scope: routes.scope,
          doorPickupSurcharge: routes.doorPickupSurcharge,
          serviceNoticeReason: routes.serviceNoticeReason,
          serviceNoticeAt: routes.serviceNoticeAt,
        },
        operator: {
          id: organizations.id,
          type: organizations.type,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
          brandLogoKey: organizations.brandLogoKey,
          status: organizations.status,
        },
      })
      .from(routeSchedules)
      .innerJoin(routes, eq(routes.id, routeSchedules.routeId))
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(eq(routeSchedules.id, scheduleId));
    if (
      !row ||
      !row.schedule.active ||
      row.route.status !== 'active' ||
      row.operator.status !== 'active'
    ) {
      throw unavailable();
    }
    const offsets = await this.database.db
      .select({
        stopId: routeStops.stopId,
        sequence: routeStops.sequence,
        minutes: routeStops.minutesFromOrigin,
      })
      .from(routeStops)
      .where(
        and(
          eq(routeStops.routeId, row.route.id),
          inArray(routeStops.stopId, [fromStopId, toStopId]),
        ),
      );
    const boarding = offsets.find((o) => o.stopId === fromStopId);
    const alighting = offsets.find((o) => o.stopId === toStopId);
    if (!boarding || !alighting || boarding.sequence >= alighting.sequence) throw unavailable();
    const occurrence = occurrenceOnServiceDate(
      serviceDate,
      row.schedule,
      boarding.minutes,
      alighting.minutes,
    );
    if (!occurrence) throw unavailable();
    // A day the line marked as no service (ADR-085).
    if (
      await isClosed(this.database.db, { id: row.schedule.id, routeId: row.route.id }, serviceDate)
    ) {
      throw unavailable();
    }

    // Independent of each other: asked together.
    const [[fare], [layout], stops, [run]] = await Promise.all([
      this.database.db
        .select({ amount: routeFares.amount, currency: routeFares.currency })
        .from(routeFares)
        .where(
          and(
            eq(routeFares.routeId, row.route.id),
            eq(routeFares.fromStopId, fromStopId),
            eq(routeFares.toStopId, toStopId),
          ),
        ),
      row.schedule.seatLayoutId
        ? this.database.db
            .select({
              decks: seatLayouts.decks,
              rows: seatLayouts.rows,
              columns: seatLayouts.columns,
              seats: seatLayouts.seats,
              body: seatLayouts.body,
              driver: seatLayouts.driver,
            })
            .from(seatLayouts)
            .where(eq(seatLayouts.id, row.schedule.seatLayoutId))
        : Promise.resolve([]),
      this.stops.summaries([fromStopId, toStopId]),
      this.database.db
        .select({
          departsAt: trips.departsAt,
          departedAt: trips.departedAt,
          delayMinutes: trips.delayMinutes,
        })
        .from(trips)
        .where(and(eq(trips.scheduleId, scheduleId), eq(trips.serviceDate, serviceDate))),
    ]);
    const {
      status: _routeStatus,
      serviceNoticeReason,
      serviceNoticeAt,
      ...routeFields
    } = row.route;
    const route = {
      ...routeFields,
      serviceNotice: serviceNoticeOf({ serviceNoticeReason, serviceNoticeAt }),
    };
    const { status: _operatorStatus, ...operator } = row.operator;
    return {
      schedule: row.schedule,
      route,
      operator,
      from: stops.get(fromStopId)!,
      to: stops.get(toStopId)!,
      occurrence,
      // A frequency day has many units under one trip: only a announced delay moves it.
      shiftMs: run ? runShiftMs(run, row.schedule.headwayMinutes !== null) : 0,
      delayMinutes: run?.delayMinutes ?? null,
      fare: fare ?? null,
      layout: layout ?? null,
      fromSequence: boarding.sequence,
      toSequence: alighting.sequence,
    };
  }

  async availability(
    scheduleId: string,
    serviceDate: string,
    fromStopId: string,
    toStopId: string,
  ): Promise<TripAvailability> {
    const context = await this.resolve(scheduleId, serviceDate, fromStopId, toStopId);
    const [[trip], serviceFeeRate, policy] = await Promise.all([
      this.database.db
        .select()
        .from(trips)
        .where(and(eq(trips.scheduleId, scheduleId), eq(trips.serviceDate, serviceDate))),
      commissionFor(this.database.db, context.operator.id, fromStopId),
      policyFor(this.database.db, context.operator.id),
    ]);
    const [assignedVehicle] = trip?.vehicleId
      ? await this.database.db
          .select({ availability: vehicles.availability, active: vehicles.active })
          .from(vehicles)
          .where(eq(vehicles.id, trip.vehicleId))
      : [];
    const operationallyConfirmed =
      (!this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') || Boolean(trip?.confirmedAt)) &&
      (!trip?.vehicleId ||
        (assignedVehicle?.active === true && assignedVehicle.availability === 'available'));
    const taken = trip
      ? await this.database.db
          .select({ seatNumber: bookingPassengers.seatNumber })
          .from(bookingPassengers)
          .innerJoin(bookings, and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()))
          .where(
            and(
              eq(bookingPassengers.tripId, trip.id),
              eq(bookingPassengers.active, true),
              // A seat freed before this passenger boards (or taken after they get off) is free
              // for this segment (ADR-163).
              overlapsSegment(context.fromSequence, context.toSequence),
            ),
          )
      : [];
    const layout = trip ? trip.layout : context.layout;
    const capacity = trip ? trip.capacity : scheduleCapacity(context.schedule);
    const pickedSeats = trip
      ? (await picksOfOthers(this.database.db, trip.id, null)).sort(compareSeats)
      : [];
    const emptySeatsOffer = await emptySeatsOfferFor(this.database.db, {
      schedule: context.schedule,
      operatorId: context.operator.id,
      fare: context.fare?.amount ?? null,
      validSeats: seatNumbersOf({ layout, capacity }),
      unavailable: [...taken.map((t) => t.seatNumber), ...pickedSeats],
    });
    return {
      scheduleId,
      serviceDate,
      operator: context.operator,
      route: { id: context.route.id, name: context.route.name },
      from: context.from,
      to: context.to,
      departsAt: context.occurrence.departsAt,
      arrivesAt: context.occurrence.arrivesAt,
      serviceClass: context.schedule.serviceClass,
      amenities: normalizeAmenities(context.schedule.amenities),
      layout,
      capacity,
      takenSeats: taken.map((t) => t.seatNumber).sort(compareSeats),
      pickedSeats,
      fare: context.fare,
      serviceFeeRate,
      delayMinutes: context.delayMinutes,
      bookable:
        isBookable(context) &&
        trip?.status !== 'cancelled' &&
        Boolean(operationallyConfirmed) &&
        !context.route.serviceNotice,
      headwayMinutes: context.schedule.headwayMinutes,
      lastDepartsAt: context.occurrence.lastDepartsAt,
      mode: context.route.mode,
      scope: context.route.scope,
      doorPickupSurcharge: context.route.doorPickupSurcharge,
      serviceNotice: context.route.serviceNotice,
      acceptsTripPacks: policy.acceptsTripPacks,
      emptySeatsOffer,
      refundPolicy: refundTiersForScope(policy, context.route.scope),
    };
  }

  /**
   * The trip of one of the organization's published departures, created if nobody has booked it
   * yet (dispatchers assign vehicles ahead of sales). 404 for anything else.
   */
  async ensure(organizationId: string, scheduleId: string, serviceDate: string): Promise<TripRow> {
    const [existing] = await this.database.db
      .select()
      .from(trips)
      .where(and(eq(trips.scheduleId, scheduleId), eq(trips.serviceDate, serviceDate)));
    if (existing) {
      if (existing.organizationId !== organizationId) throw unavailable();
      return existing;
    }
    const ends = await this.database.db
      .select({ stopId: routeStops.stopId })
      .from(routeSchedules)
      .innerJoin(
        routes,
        and(eq(routes.id, routeSchedules.routeId), eq(routes.organizationId, organizationId)),
      )
      .innerJoin(routeStops, eq(routeStops.routeId, routes.id))
      .where(eq(routeSchedules.id, scheduleId))
      .orderBy(asc(routeStops.sequence));
    if (ends.length < 2) throw unavailable();
    const context = await this.resolve(
      scheduleId,
      serviceDate,
      ends[0]!.stopId,
      ends[ends.length - 1]!.stopId,
    );
    return this.database.db.transaction((tx) => this.getOrCreate(tx, context));
  }

  /** The trip row for this departure, created (with a seat map snapshot) on first use. */
  async getOrCreate(tx: Transaction, context: DepartureContext): Promise<TripRow> {
    const { schedule, occurrence } = context;
    const departureTime = schedule.departureTime.slice(0, 5);
    await tx
      .insert(trips)
      .values({
        scheduleId: schedule.id,
        routeId: context.route.id,
        organizationId: context.operator.id,
        serviceDate: occurrence.serviceDate,
        departsAt: new Date(`${occurrence.serviceDate}T${departureTime}:00-04:00`),
        layout: context.layout,
        capacity: scheduleCapacity(schedule),
      })
      .onConflictDoNothing({ target: [trips.scheduleId, trips.serviceDate] });
    const [trip] = await tx
      .select()
      .from(trips)
      .where(and(eq(trips.scheduleId, schedule.id), eq(trips.serviceDate, occurrence.serviceDate)));
    return trip!;
  }
}

/**
 * Bookable while the vehicle has not left the boarding stop (on a frequency service, until the
 * last unit of the day leaves it) and there is a price.
 */
export function isBookable(context: DepartureContext, now = Date.now()): boolean {
  return context.fare !== null && !hasLeft(context.occurrence, now, context.shiftMs);
}

/** Seat numbers that exist on a trip: the map's, or `1`…`capacity`. */
export function seatNumbersOf(trip: Pick<TripRow, 'layout' | 'capacity'>): Set<string> {
  return new Set(
    trip.layout
      ? trip.layout.seats.map((s) => s.number)
      : Array.from({ length: trip.capacity }, (_, i) => String(i + 1)),
  );
}

/** Numeric seats in numeric order, then the rest alphabetically. */
export function compareSeats(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true });
}
