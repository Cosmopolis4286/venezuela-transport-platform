import { HttpStatus, Injectable } from '@nestjs/common';
import {
  isTimeOfDay,
  MAX_HEADWAY_MINUTES,
  MIN_HEADWAY_MINUTES,
  modesFor,
  MOTORCYCLE_SEATS,
  runsRoutes,
  type Fare,
  type LiveMapVisibility,
  type LiveSharing,
  type Route,
  type RouteInput,
  type RouteStatus,
  type RouteSummary,
  type Schedule,
  type ServiceNotice,
  type ScheduleInput,
  defaultPayee,
  EMPTY_SEATS_MAX_CAPACITY,
  normalizeAmenities,
} from '@vtp/shared-types';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { isEmptySeatsPercent } from '../bookings/empty-seats.js';
import { FleetService } from '../fleet/fleet.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import {
  routeFares,
  routes,
  routeSchedules,
  routeStops,
  stops,
  type RouteRow,
  type RouteScheduleRow,
} from './network.schema.js';
import { isCalendarDate } from './departures.js';
import { OfficialFaresService } from './official-fares.service.js';
import { assertRiverTransportEnabled } from './river-transport.js';
import { toSummary } from './stops.service.js';

const MAX_SCHEDULES_PER_ROUTE = 100;

/** Allowed status changes. A route never goes back to draft once published. */
const STATUS_TRANSITIONS: Record<RouteStatus, RouteStatus[]> = {
  draft: ['active'],
  active: ['inactive'],
  inactive: ['active'],
};

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const conflict = ApiException.conflict;
const notFound = (message = 'Route not found') =>
  new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

@Injectable()
export class RoutesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly fleet: FleetService,
    private readonly officialFares: OfficialFaresService,
  ) {}

  async list(organizationId: string): Promise<RouteSummary[]> {
    const rows = await this.database.db
      .select()
      .from(routes)
      .where(eq(routes.organizationId, organizationId))
      .orderBy(asc(routes.name));
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const stopRows = await this.database.db
      .select({ routeId: routeStops.routeId, sequence: routeStops.sequence, stop: stops })
      .from(routeStops)
      .innerJoin(stops, eq(stops.id, routeStops.stopId))
      .where(inArray(routeStops.routeId, ids))
      .orderBy(asc(routeStops.routeId), asc(routeStops.sequence));
    const scheduleCounts = await this.database.db
      .select({ routeId: routeSchedules.routeId, total: count() })
      .from(routeSchedules)
      .where(inArray(routeSchedules.routeId, ids))
      .groupBy(routeSchedules.routeId);
    return rows.map((route) => {
      const own = stopRows.filter((s) => s.routeId === route.id);
      return {
        id: route.id,
        name: route.name,
        mode: route.mode,
        status: route.status,
        serviceNotice: serviceNoticeOf(route),
        origin: toSummary(own[0]!.stop),
        destination: toSummary(own.at(-1)!.stop),
        stopCount: own.length,
        scheduleCount: scheduleCounts.find((c) => c.routeId === route.id)?.total ?? 0,
      };
    });
  }

  async get(access: OrganizationAccess, routeId: string): Promise<Route> {
    return this.load(await this.requireRoute(access, routeId));
  }

  async create(
    access: OrganizationAccess,
    input: RouteInput,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    if (!runsRoutes(access.organization.type)) {
      throw conflict(
        'Only bus companies, taxi lines and motorcycle taxi lines publish routes',
        'ORGANIZATION_TYPE_NOT_ALLOWED',
      );
    }
    const allowed = modesFor(access.organization.type);
    const mode = input.mode ?? allowed[0]!;
    if (!allowed.includes(mode)) {
      throw conflict(
        'This organization does not run that kind of vehicle',
        'TRANSPORT_MODE_NOT_ALLOWED',
      );
    }
    if (mode === 'boat') await assertRiverTransportEnabled(this.database.db);
    // Motorcycle taxi lines only run urban and suburban routes (ADR-028).
    const scope =
      input.scope ?? (access.organization.type === 'moto_line' ? 'suburban' : 'interurban');
    if (access.organization.type === 'moto_line' && scope !== 'suburban') {
      throw conflict('Motorcycle taxi lines only publish suburban routes', 'SERVICE_NOT_ALLOWED');
    }
    await this.assertStops(input.stops);
    const route = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(routes)
        .values({
          organizationId: access.organization.id,
          name: input.name.trim(),
          scope,
          payeeOverride: input.payeeOverride ?? null,
          doorPickupSurcharge: input.doorPickupSurcharge ?? null,
          distanceKm: input.distanceKm ?? null,
          driverDepartures: input.driverDepartures ?? false,
          liveMap: input.liveMap ?? 'off',
          liveSharing: input.liveSharing ?? 'auto',
          mode,
          createdBy: actor.user.id,
        })
        .returning();
      await this.writeStops(tx, row!.id, input.stops);
      return row!;
    });
    await this.record('route.created', route, actor, meta);
    return this.load(route);
  }

  /** Renames and/or replaces the stops. Fares that no longer fit the new order are dropped. */
  async update(
    access: OrganizationAccess,
    routeId: string,
    input: Partial<Omit<RouteInput, 'mode'>>,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    if (input.stops) await this.assertStops(input.stops);
    if (access.organization.type === 'moto_line' && input.scope && input.scope !== 'suburban') {
      throw conflict('Motorcycle taxi lines only publish suburban routes', 'SERVICE_NOT_ALLOWED');
    }
    let droppedFares = 0;
    await this.database.db.transaction(async (tx) => {
      if (
        input.name ||
        input.scope ||
        input.payeeOverride !== undefined ||
        input.doorPickupSurcharge !== undefined ||
        input.distanceKm !== undefined ||
        input.driverDepartures !== undefined ||
        input.liveMap !== undefined ||
        input.liveSharing !== undefined
      ) {
        await tx
          .update(routes)
          .set({
            ...(input.name ? { name: input.name.trim() } : {}),
            ...(input.scope ? { scope: input.scope } : {}),
            ...(input.payeeOverride !== undefined ? { payeeOverride: input.payeeOverride } : {}),
            ...(input.doorPickupSurcharge !== undefined
              ? { doorPickupSurcharge: input.doorPickupSurcharge }
              : {}),
            ...(input.distanceKm !== undefined ? { distanceKm: input.distanceKm } : {}),
            ...(input.driverDepartures !== undefined
              ? { driverDepartures: input.driverDepartures }
              : {}),
            ...(input.liveMap !== undefined ? { liveMap: input.liveMap } : {}),
            ...(input.liveSharing !== undefined ? { liveSharing: input.liveSharing } : {}),
          })
          .where(eq(routes.id, route.id));
      }
      if (input.stops) {
        await tx.delete(routeStops).where(eq(routeStops.routeId, route.id));
        await this.writeStops(tx, route.id, input.stops);
        const order = new Map(input.stops.map((s, index) => [s.stopId, index]));
        const fares = await tx.select().from(routeFares).where(eq(routeFares.routeId, route.id));
        for (const fare of fares) {
          const from = order.get(fare.fromStopId);
          const to = order.get(fare.toStopId);
          if (from === undefined || to === undefined || from >= to) {
            droppedFares += 1;
            await tx
              .delete(routeFares)
              .where(
                and(
                  eq(routeFares.routeId, route.id),
                  eq(routeFares.fromStopId, fare.fromStopId),
                  eq(routeFares.toStopId, fare.toStopId),
                ),
              );
          }
        }
      }
    });
    await this.record('route.updated', route, actor, meta, {
      stopsReplaced: Boolean(input.stops),
      ...(input.scope ? { scope: input.scope } : {}),
      ...(input.payeeOverride !== undefined ? { payeeOverride: input.payeeOverride } : {}),
      ...(input.doorPickupSurcharge !== undefined
        ? { doorPickupSurcharge: input.doorPickupSurcharge }
        : {}),
      ...(input.distanceKm !== undefined ? { distanceKm: input.distanceKm } : {}),
      ...(input.liveMap !== undefined ? { liveMap: input.liveMap } : {}),
      ...(input.liveSharing !== undefined ? { liveSharing: input.liveSharing } : {}),
      droppedFares,
    });
    return this.load(route);
  }

  /** Only drafts can be deleted; published routes are deactivated instead. */
  async remove(
    access: OrganizationAccess,
    routeId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const route = await this.requireRoute(access, routeId);
    if (route.status !== 'draft')
      throw conflict('Deactivate published routes instead of deleting them', 'ROUTE_PUBLISHED');
    await this.database.db.delete(routes).where(eq(routes.id, route.id));
    await this.record('route.deleted', route, actor, meta);
  }

  async changeStatus(
    access: OrganizationAccess,
    routeId: string,
    status: RouteStatus,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    if (!STATUS_TRANSITIONS[route.status].includes(status)) {
      throw conflict(`Cannot change a ${route.status} route to ${status}`, 'ROUTE_WRONG_STATUS');
    }
    if (status === 'active') {
      if (route.mode === 'boat') await assertRiverTransportEnabled(this.database.db);
      if (access.organization.status !== 'active') {
        throw conflict(
          'The organization must be approved before publishing routes',
          'ORGANIZATION_NOT_APPROVED',
        );
      }
      const current = await this.load(route);
      if (!current.schedules.some((s) => s.active)) {
        throw conflict(
          'Add at least one active schedule before publishing the route',
          'ROUTE_NEEDS_SCHEDULE',
        );
      }
      const origin = current.stops[0]!.stop.id;
      const destination = current.stops.at(-1)!.stop.id;
      if (!current.fares.some((f) => f.fromStopId === origin && f.toStopId === destination)) {
        throw conflict(
          'Set the fare from the origin to the final destination before publishing',
          'ROUTE_NEEDS_FARE',
        );
      }
    }
    // Conditional on the status read above, so two concurrent changes cannot both apply.
    const [updated] = await this.database.db
      .update(routes)
      .set({ status })
      .where(and(eq(routes.id, route.id), eq(routes.status, route.status)))
      .returning();
    if (!updated) throw conflict('The route changed, reload and retry', 'RELOAD_AND_RETRY');
    await this.record('route.status_changed', route, actor, meta, {
      from: route.status,
      to: status,
    });
    return this.load(updated);
  }

  async replaceFares(
    access: OrganizationAccess,
    routeId: string,
    fares: Fare[],
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    const order = new Map(
      (
        await this.database.db
          .select({ stopId: routeStops.stopId, sequence: routeStops.sequence })
          .from(routeStops)
          .where(eq(routeStops.routeId, route.id))
      ).map((s) => [s.stopId, s.sequence]),
    );
    const seen = new Set<string>();
    for (const fare of fares) {
      const from = order.get(fare.fromStopId);
      const to = order.get(fare.toStopId);
      if (from === undefined || to === undefined)
        throw invalid('Every fare must use stops of this route');
      if (from >= to) throw invalid('Fares go from a stop to a later stop of the route');
      if (Number(fare.amount) <= 0) throw invalid('Fares must be greater than zero');
      const key = `${fare.fromStopId}:${fare.toStopId}`;
      if (seen.has(key)) throw invalid('Each pair of stops can have only one fare');
      seen.add(key);
    }
    await this.database.db.transaction(async (tx) => {
      await tx.delete(routeFares).where(eq(routeFares.routeId, route.id));
      if (fares.length) {
        await tx.insert(routeFares).values(fares.map((fare) => ({ ...fare, routeId: route.id })));
      }
    });
    await this.record('route.fares_replaced', route, actor, meta, { count: fares.length });
    return this.load(route);
  }

  async addSchedule(
    access: OrganizationAccess,
    routeId: string,
    input: ScheduleInput,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    assertWindow(input.validFrom, input.validUntil ?? null);
    const [{ total }] = (await this.database.db
      .select({ total: count() })
      .from(routeSchedules)
      .where(eq(routeSchedules.routeId, route.id))) as [{ total: number }];
    if (total >= MAX_SCHEDULES_PER_ROUTE)
      throw conflict('This route has too many schedules', 'TOO_MANY_SCHEDULES');
    const seating = await this.seating(access, route, input.seatLayoutId ?? null, input.seats);
    const frequency = frequencyOf(
      input.departureTime,
      input.headwayMinutes ?? null,
      input.lastDepartureTime ?? null,
      seating.seatLayoutId,
    );
    const [schedule] = await this.database.db
      .insert(routeSchedules)
      .values({
        routeId: route.id,
        departureTime: input.departureTime,
        daysOfWeek: normalizeDays(input.daysOfWeek),
        validFrom: input.validFrom,
        validUntil: input.validUntil ?? null,
        serviceClass: input.serviceClass,
        amenities: normalizeAmenities(input.amenities ?? []),
        ...seating,
        ...frequency,
        minPassengers: minPassengersOf(
          input.minPassengers ?? null,
          seating.seats,
          frequency.headwayMinutes,
        ),
        ...emptySeatsOf(access, input.allowEmptySeats ?? false, input.emptySeatsPercent ?? null, {
          seats: seating.seats,
          headwayMinutes: frequency.headwayMinutes,
        }),
        active: input.active ?? true,
      })
      .returning();
    await this.record('route.schedule_created', route, actor, meta, { scheduleId: schedule!.id });
    return this.load(route);
  }

  async updateSchedule(
    access: OrganizationAccess,
    routeId: string,
    scheduleId: string,
    input: Partial<ScheduleInput>,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    const current = await this.requireSchedule(route.id, scheduleId);
    const validFrom = input.validFrom ?? current.validFrom;
    const validUntil = input.validUntil === undefined ? current.validUntil : input.validUntil;
    assertWindow(validFrom, validUntil);
    const seating = await this.seating(
      access,
      route,
      input.seatLayoutId === undefined ? current.seatLayoutId : input.seatLayoutId,
      input.seats ?? current.seats,
    );
    const frequency = frequencyOf(
      input.departureTime ?? current.departureTime.slice(0, 5),
      input.headwayMinutes === undefined ? current.headwayMinutes : input.headwayMinutes,
      input.lastDepartureTime === undefined
        ? (current.lastDepartureTime?.slice(0, 5) ?? null)
        : input.lastDepartureTime,
      seating.seatLayoutId,
    );
    await this.database.db
      .update(routeSchedules)
      .set({
        ...(input.departureTime ? { departureTime: input.departureTime } : {}),
        ...(input.daysOfWeek ? { daysOfWeek: normalizeDays(input.daysOfWeek) } : {}),
        validFrom,
        validUntil,
        ...(input.serviceClass ? { serviceClass: input.serviceClass } : {}),
        ...(input.amenities ? { amenities: normalizeAmenities(input.amenities) } : {}),
        ...seating,
        ...frequency,
        minPassengers: minPassengersOf(
          input.minPassengers === undefined ? current.minPassengers : input.minPassengers,
          seating.seats,
          frequency.headwayMinutes,
        ),
        ...(input.allowEmptySeats === undefined && input.emptySeatsPercent === undefined
          ? emptySeatsKept(current, seating.seats, frequency.headwayMinutes)
          : emptySeatsOf(
              access,
              input.allowEmptySeats ?? current.allowEmptySeats,
              input.emptySeatsPercent === undefined
                ? current.emptySeatsPercent
                : input.emptySeatsPercent,
              { seats: seating.seats, headwayMinutes: frequency.headwayMinutes },
            )),
        ...(input.active === undefined ? {} : { active: input.active }),
      })
      .where(eq(routeSchedules.id, current.id));
    await this.record('route.schedule_updated', route, actor, meta, { scheduleId });
    return this.load(route);
  }

  async removeSchedule(
    access: OrganizationAccess,
    routeId: string,
    scheduleId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Route> {
    const route = await this.requireRoute(access, routeId);
    const schedule = await this.requireSchedule(route.id, scheduleId);
    const [booked] = await this.database.db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.scheduleId, schedule.id))
      .limit(1);
    if (booked)
      throw conflict(
        'This schedule has bookings; pause it instead of deleting it',
        'SCHEDULE_HAS_BOOKINGS',
      );
    await this.database.db.delete(routeSchedules).where(eq(routeSchedules.id, schedule.id));
    await this.record('route.schedule_deleted', route, actor, meta, { scheduleId });
    return this.load(route);
  }

  /**
   * With a seat layout the schedule takes its capacity; without one, `seats` is required. A
   * motorcycle departure carries one passenger, without a seat map.
   */
  private async seating(
    access: OrganizationAccess,
    route: RouteRow,
    seatLayoutId: string | null,
    seats: number | undefined,
  ): Promise<{ seatLayoutId: string | null; seats: number }> {
    if (route.mode === 'motorcycle') {
      if (seatLayoutId || (seats !== undefined && seats !== MOTORCYCLE_SEATS)) {
        throw conflict(
          'A motorcycle carries one passenger and has no seat map',
          'MOTORCYCLE_ONE_PASSENGER',
        );
      }
      return { seatLayoutId: null, seats: MOTORCYCLE_SEATS };
    }
    if (seatLayoutId) {
      const layout = await this.fleet.require(access.organization.id, seatLayoutId);
      return { seatLayoutId: layout.id, seats: layout.capacity };
    }
    if (!seats) throw invalid('Set the number of seats or choose a seat layout');
    return { seatLayoutId: null, seats };
  }

  /** The route of this organization, or 404 (other organizations' routes are not revealed). */
  private async requireRoute(access: OrganizationAccess, routeId: string): Promise<RouteRow> {
    const [route] = await this.database.db
      .select()
      .from(routes)
      .where(and(eq(routes.id, routeId), eq(routes.organizationId, access.organization.id)));
    if (!route) throw notFound();
    return route;
  }

  private async requireSchedule(routeId: string, scheduleId: string): Promise<RouteScheduleRow> {
    const [schedule] = await this.database.db
      .select()
      .from(routeSchedules)
      .where(and(eq(routeSchedules.id, scheduleId), eq(routeSchedules.routeId, routeId)));
    if (!schedule) throw notFound('Schedule not found');
    return schedule;
  }

  /** Origin at 0 minutes, strictly increasing times, each stop once, all stops active. */
  private async assertStops(list: RouteInput['stops']): Promise<void> {
    if (list[0]!.minutesFromOrigin !== 0) throw invalid('The origin must be at 0 minutes');
    for (let i = 1; i < list.length; i++) {
      if (list[i]!.minutesFromOrigin <= list[i - 1]!.minutesFromOrigin) {
        throw invalid('Each stop must be reached after the previous one');
      }
    }
    const ids = list.map((s) => s.stopId);
    if (new Set(ids).size !== ids.length) throw invalid('A stop can appear only once in a route');
    const found = await this.database.db
      .select({ id: stops.id })
      .from(stops)
      // A stop still in review is only for the driver's own provisional departure (ADR-322).
      .where(and(inArray(stops.id, ids), eq(stops.active, true), eq(stops.provisional, false)));
    if (found.length !== ids.length)
      throw invalid('Every stop must exist in the catalog and be active');
  }

  private async writeStops(tx: Transaction, routeId: string, list: RouteInput['stops']) {
    await tx.insert(routeStops).values(
      list.map((stop, sequence) => ({
        routeId,
        stopId: stop.stopId,
        sequence,
        minutesFromOrigin: stop.minutesFromOrigin,
      })),
    );
  }

  private async load(route: RouteRow): Promise<Route> {
    const [current, stopRows, fares, schedules] = await Promise.all([
      this.database.db.select().from(routes).where(eq(routes.id, route.id)),
      this.database.db
        .select({ routeStop: routeStops, stop: stops })
        .from(routeStops)
        .innerJoin(stops, eq(stops.id, routeStops.stopId))
        .where(eq(routeStops.routeId, route.id))
        .orderBy(asc(routeStops.sequence)),
      this.database.db.select().from(routeFares).where(eq(routeFares.routeId, route.id)),
      this.database.db
        .select()
        .from(routeSchedules)
        .where(eq(routeSchedules.routeId, route.id))
        .orderBy(asc(routeSchedules.departureTime), asc(routeSchedules.createdAt)),
    ]);
    const row = current[0] ?? route;
    const sequence = new Map(stopRows.map((s) => [s.stop.id, s.routeStop.sequence]));
    return {
      id: row.id,
      organizationId: row.organizationId,
      name: row.name,
      mode: row.mode,
      status: row.status,
      scope: row.scope,
      payeeOverride: row.payeeOverride,
      payee: row.payeeOverride ?? defaultPayee(row.scope),
      doorPickupSurcharge: row.doorPickupSurcharge,
      distanceKm: row.distanceKm,
      driverDepartures: row.driverDepartures,
      liveMap: row.liveMap as LiveMapVisibility,
      liveSharing: row.liveSharing as LiveSharing,
      serviceNotice: serviceNoticeOf(row),
      stops: stopRows.map(({ routeStop, stop }) => ({
        stop: toSummary(stop),
        sequence: routeStop.sequence,
        minutesFromOrigin: routeStop.minutesFromOrigin,
      })),
      fares: fares
        .map((fare) => ({
          fromStopId: fare.fromStopId,
          toStopId: fare.toStopId,
          amount: fare.amount,
          currency: fare.currency,
        }))
        .sort(
          (a, b) =>
            sequence.get(a.fromStopId)! - sequence.get(b.fromStopId)! ||
            sequence.get(a.toStopId)! - sequence.get(b.toStopId)!,
        ),
      officialFares: await this.officialFares.forRoute(row.mode, fares),
      schedules: schedules.map(toSchedule),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private record(
    action: string,
    route: RouteRow,
    actor: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'route',
      targetId: route.id,
      ip: meta.ip,
      metadata: { organizationId: route.organizationId, ...metadata },
    });
  }
}

function normalizeDays(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

/**
 * Frequency service (ADR-032): both fields or neither, a headway in range, the last unit on the
 * same day after the first, and no seat map (open tickets have no seat).
 */
function frequencyOf(
  departureTime: string,
  headwayMinutes: number | null,
  lastDepartureTime: string | null,
  seatLayoutId: string | null,
): { headwayMinutes: number | null; lastDepartureTime: string | null } {
  if (headwayMinutes === null && lastDepartureTime === null) {
    return { headwayMinutes: null, lastDepartureTime: null };
  }
  if (headwayMinutes === null || lastDepartureTime === null) {
    throw invalid('Send headwayMinutes and lastDepartureTime together, or neither');
  }
  if (
    !Number.isInteger(headwayMinutes) ||
    headwayMinutes < MIN_HEADWAY_MINUTES ||
    headwayMinutes > MAX_HEADWAY_MINUTES
  ) {
    throw invalid(
      `headwayMinutes must be between ${MIN_HEADWAY_MINUTES} and ${MAX_HEADWAY_MINUTES}`,
    );
  }
  if (!isTimeOfDay(lastDepartureTime) || lastDepartureTime < departureTime.slice(0, 5)) {
    throw invalid('lastDepartureTime must be on the same day, at or after departureTime');
  }
  if (seatLayoutId) throw invalid('A frequency schedule sells open tickets: remove the seat map');
  return { headwayMinutes, lastDepartureTime };
}

function assertWindow(validFrom: string, validUntil: string | null) {
  if (!isCalendarDate(validFrom)) throw invalid('validFrom is not a valid date');
  if (validUntil !== null) {
    if (!isCalendarDate(validUntil)) throw invalid('validUntil is not a valid date');
    if (validUntil < validFrom) throw invalid('validUntil must be on or after validFrom');
  }
}

/** The "sin servicio" notice of a route (ADR-058); null when it runs. */
export function serviceNoticeOf(route: {
  serviceNoticeReason: string | null;
  serviceNoticeAt: Date | null;
}): ServiceNotice | null {
  return route.serviceNoticeReason && route.serviceNoticeAt
    ? { reason: route.serviceNoticeReason, since: route.serviceNoticeAt.toISOString() }
    : null;
}

export function toSchedule(row: RouteScheduleRow): Schedule {
  return {
    id: row.id,
    departureTime: row.departureTime.slice(0, 5),
    daysOfWeek: row.daysOfWeek,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
    serviceClass: row.serviceClass,
    amenities: normalizeAmenities(row.amenities),
    seats: row.seats,
    seatLayoutId: row.seatLayoutId,
    headwayMinutes: row.headwayMinutes,
    lastDepartureTime: row.lastDepartureTime?.slice(0, 5) ?? null,
    minPassengers: row.minPassengers,
    allowEmptySeats: row.allowEmptySeats,
    emptySeatsPercent: row.emptySeatsPercent,
    active: row.active,
    publishedByDriver: row.publishedByUserId !== null,
  };
}

/**
 * "Pay the empty seats" (ADR-219): only on the platform's own line, cars of up to 8 seats and not
 * on a frequency service; the price is a whole percentage from 50 to 100 (null: the default).
 */
function emptySeatsOf(
  access: OrganizationAccess,
  allow: boolean,
  percent: number | null,
  schedule: { seats: number; headwayMinutes: number | null },
): { allowEmptySeats: boolean; emptySeatsPercent: number | null } {
  if (!allow) return { allowEmptySeats: false, emptySeatsPercent: null };
  if (!access.organization.operatedByPlatform) {
    throw invalid('Paying the empty seats is only available on the platform line');
  }
  if (schedule.headwayMinutes !== null || schedule.seats > EMPTY_SEATS_MAX_CAPACITY) {
    throw invalid(
      `Empty seats apply to one departure of a vehicle of up to ${EMPTY_SEATS_MAX_CAPACITY} seats`,
    );
  }
  if (percent !== null && !isEmptySeatsPercent(percent)) {
    throw invalid('emptySeatsPercent must be a whole number from 50 to 100');
  }
  return { allowEmptySeats: true, emptySeatsPercent: percent };
}

/** An edit that leaves the setting alone must still turn it off if the schedule stops fitting. */
function emptySeatsKept(
  current: { allowEmptySeats: boolean; emptySeatsPercent: number | null },
  seats: number,
  headwayMinutes: number | null,
): { allowEmptySeats: boolean; emptySeatsPercent: number | null } {
  return current.allowEmptySeats && (headwayMinutes !== null || seats > EMPTY_SEATS_MAX_CAPACITY)
    ? { allowEmptySeats: false, emptySeatsPercent: null }
    : { allowEmptySeats: current.allowEmptySeats, emptySeatsPercent: current.emptySeatsPercent };
}

/** "Sale cuando se llena": between 2 and the seats, and never on a frequency schedule. */
function minPassengersOf(
  minPassengers: number | null,
  seats: number,
  headwayMinutes: number | null,
): number | null {
  if (minPassengers === null) return null;
  if (headwayMinutes !== null) throw invalid('minPassengers does not apply to frequency schedules');
  if (!Number.isInteger(minPassengers) || minPassengers < 2 || minPassengers > seats) {
    throw invalid('minPassengers must be between 2 and the seats of the vehicle');
  }
  return minPassengers;
}
