import { lineRatings } from '../reviews/ratings.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  aboveOfficial,
  fareInUsd,
  type Departure,
  type Journey,
  type LiveMapVisibility,
  type NextDeparture,
  type TransportMode,
  NEXT_DEPARTURE_DAYS,
  normalizeAmenities,
} from '@vtp/shared-types';
import { and, eq, gt, gte, inArray, lte, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AppConfigService } from '../../config/app-config.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { takenSeatCounts } from '../bookings/occupancy.js';
import { NO_HISTORY, reliabilityStats } from '../site/reliability.js';
import { organizations } from '../organizations/organizations.schema.js';
import {
  addDays,
  isCalendarDate,
  occurrencesOn,
  scheduleCapacity,
  todayInVenezuela,
  hasLeft,
  runShiftMs,
} from './departures.js';
import { closedDatesBySchedule } from './closures.js';
import {
  connect,
  connectAgain,
  middleLegs,
  rankJourneys,
  transferPairs,
  type Point,
} from './journeys.js';

/** Trips with two changes are looked for only when fewer one-change trips than this were found. */
const MIN_ONE_CHANGE_JOURNEYS = 3;

/** A departure can leave its origin up to this many days before it reaches a later stop. */
const MAX_DAYS_BACK = 3;
import { commissionFor } from '../settlements/ledger.js';
import { routeFares, routes, routeSchedules, routeStops, stops } from './network.schema.js';
import { OfficialFaresService } from './official-fares.service.js';
import { isRiverTransportEnabled } from './river-transport.js';
import { serviceNoticeOf } from './routes.service.js';
import { StopsService } from './stops.service.js';

/** How far ahead passengers can search. */
export const SEARCH_HORIZON_DAYS = 180;

@Injectable()
export class SearchService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stops: StopsService,
    private readonly officialFares: OfficialFaresService,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Trips with one change (ADR-141), or two when there are few of those (ADR-149): for each stop
   * where a line from `from` and a line to `to` meet, the departures of both legs are joined when
   * there is time to change vehicles. Only suggestions: each leg is booked on its own. Later legs
   * may leave the next day.
   */
  async journeys(from: string, to: string, date: string, mode?: TransportMode): Promise<Journey[]> {
    if (from === to) throw invalid('Choose different stops for origin and destination');
    if (!isCalendarDate(date)) throw invalid('date is not a valid date');
    const today = todayInVenezuela();
    const last = addDays(today, SEARCH_HORIZON_DAYS);
    if (date < today || date > last) {
      throw invalid(`Search between today and ${SEARCH_HORIZON_DAYS} days ahead`);
    }
    const reached = await this.reachableFrom(from);
    const serving = await this.servingTo(to);
    const found: Journey[] = [];
    for (const { arriveId, departId, walkMeters } of await this.transferPlaces(
      from,
      to,
      reached,
      serving,
    )) {
      const first = await this.departures(from, arriveId, date, mode);
      if (!first.length) continue;
      const second = await this.departuresOver(departId, to, [date, addDays(date, 1)], last, mode);
      found.push(...connect(first, second, walkMeters));
    }
    if (rankJourneys(found).length < MIN_ONE_CHANGE_JOURNEYS) {
      const links = await this.middleLinks(reached, serving);
      for (const { fromId, toId } of middleLegs(reached, serving, links, [from, to])) {
        const first = await this.departures(from, fromId, date, mode);
        if (!first.length) continue;
        const middle = await this.departuresOver(
          fromId,
          toId,
          [date, addDays(date, 1)],
          last,
          mode,
        );
        const two = connect(first, middle);
        if (!two.length) continue;
        const dates = [date, addDays(date, 1), addDays(date, 2)];
        const third = await this.departuresOver(toId, to, dates, last, mode);
        found.push(...connectAgain(two, third));
      }
    }
    return rankJourneys(found);
  }

  /** Departures on each of `dates` that is not past `last`, joined. */
  private async departuresOver(
    from: string,
    to: string,
    dates: string[],
    last: string,
    mode?: TransportMode,
  ): Promise<Departure[]> {
    const lists = await Promise.all(
      dates.filter((d) => d <= last).map((d) => this.departures(from, to, d, mode)),
    );
    return lists.flat();
  }

  /** Stops that some active route reaches after `from`. */
  private async reachableFrom(from: string): Promise<string[]> {
    const reachable = alias(routeStops, 'reachable');
    const boarding = alias(routeStops, 'boarding');
    const rows = await this.database.db
      .selectDistinct({ stopId: reachable.stopId })
      .from(boarding)
      .innerJoin(
        reachable,
        and(eq(reachable.routeId, boarding.routeId), gt(reachable.sequence, boarding.sequence)),
      )
      .innerJoin(routes, and(eq(routes.id, boarding.routeId), eq(routes.status, 'active')))
      .where(eq(boarding.stopId, from));
    return rows.map((row) => row.stopId);
  }

  /** Stops that some active route serves before `to`. */
  private async servingTo(to: string): Promise<string[]> {
    const reaching = alias(routeStops, 'reaching');
    const alighting = alias(routeStops, 'alighting');
    const rows = await this.database.db
      .selectDistinct({ stopId: reaching.stopId })
      .from(alighting)
      .innerJoin(
        reaching,
        and(eq(reaching.routeId, alighting.routeId), gt(alighting.sequence, reaching.sequence)),
      )
      .innerJoin(routes, and(eq(routes.id, alighting.routeId), eq(routes.status, 'active')))
      .where(eq(alighting.stopId, to));
    return rows.map((row) => row.stopId);
  }

  /** Pairs of stops of one active route, in travel order, from `starts` to `ends` (ADR-149). */
  private async middleLinks(starts: string[], ends: string[]) {
    if (!starts.length || !ends.length) return [];
    const a = alias(routeStops, 'link_from');
    const b = alias(routeStops, 'link_to');
    const rows = await this.database.db
      .selectDistinct({ fromId: a.stopId, toId: b.stopId, fromSeq: a.sequence, toSeq: b.sequence })
      .from(a)
      .innerJoin(b, and(eq(b.routeId, a.routeId), gt(b.sequence, a.sequence)))
      .innerJoin(routes, and(eq(routes.id, a.routeId), eq(routes.status, 'active')))
      .where(and(inArray(a.stopId, starts), inArray(b.stopId, ends)));
    return rows.map((r) => ({ fromId: r.fromId, toId: r.toId, stopsBetween: r.toSeq - r.fromSeq }));
  }

  /**
   * Places to change: stops that some active route reaches after `from` paired with stops that
   * some active route serves before `to`, the same stop or two stops a short walk apart (ADR-144).
   */
  private async transferPlaces(from: string, to: string, arrivals: string[], departures: string[]) {
    if (!arrivals.length || !departures.length) return [];
    const located = await this.database.db
      .select({ id: stops.id, location: stops.location })
      .from(stops)
      .where(inArray(stops.id, [...new Set([...arrivals, ...departures])]));
    const locations = new Map<string, Point>();
    for (const row of located) if (row.location) locations.set(row.id, row.location);
    return transferPairs(arrivals, departures, locations, [from, to]);
  }

  /**
   * The first day after `date` (within `NEXT_DEPARTURE_DAYS`) with a departure between the same
   * stops, for an empty search to suggest (ADR-156). The days are looked at together; only an
   * empty search asks, so the extra queries are rare.
   */
  async nextDepartureDate(
    from: string,
    to: string,
    date: string,
    mode?: TransportMode,
  ): Promise<NextDeparture> {
    if (from === to) throw invalid('Choose different stops for origin and destination');
    if (!isCalendarDate(date)) throw invalid('date is not a valid date');
    const today = todayInVenezuela();
    const last = addDays(today, SEARCH_HORIZON_DAYS);
    // Never a past day (a search rejects it), and nothing beyond the search horizon.
    const days = Array.from({ length: NEXT_DEPARTURE_DAYS }, (_, i) => addDays(date, i + 1)).filter(
      (day) => day >= today && day <= last,
    );
    const results = await Promise.all(days.map((day) => this.departures(from, to, day, mode)));
    const index = results.findIndex((found) => found.length > 0);
    return { date: index === -1 ? null : days[index]! };
  }

  /**
   * Departures from `from` to `to` on `date` (local), computed from the published schedules of
   * active routes of active organizations. Nothing is stored per trip yet.
   */
  async departures(
    from: string,
    to: string,
    date: string,
    mode?: TransportMode,
  ): Promise<Departure[]> {
    if (from === to) throw invalid('Choose different stops for origin and destination');
    if (!isCalendarDate(date)) throw invalid('date is not a valid date');
    const today = todayInVenezuela();
    if (date < today || date > addDays(today, SEARCH_HORIZON_DAYS)) {
      throw invalid(`Search between today and ${SEARCH_HORIZON_DAYS} days ahead`);
    }

    // Zones that are coming soon or paused sell nothing (ADR-028).
    if (!(await this.stops.areServed([from, to]))) return [];

    // Boats show up only while an administrator has river transport on (ADR-179).
    const boats = await isRiverTransportEnabled(this.database.db);
    const boarding = alias(routeStops, 'boarding');
    const alighting = alias(routeStops, 'alighting');
    const rows = await this.database.db
      .select({
        schedule: routeSchedules,
        route: { id: routes.id, name: routes.name },
        mode: routes.mode,
        scope: routes.scope,
        doorPickupSurcharge: routes.doorPickupSurcharge,
        liveMap: routes.liveMap,
        serviceNoticeReason: routes.serviceNoticeReason,
        serviceNoticeAt: routes.serviceNoticeAt,
        operator: {
          id: organizations.id,
          type: organizations.type,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
          brandLogoKey: organizations.brandLogoKey,
        },
        fromOffset: boarding.minutesFromOrigin,
        toOffset: alighting.minutesFromOrigin,
        fromSequence: boarding.sequence,
        toSequence: alighting.sequence,
        fare: { amount: routeFares.amount, currency: routeFares.currency },
      })
      .from(boarding)
      .innerJoin(
        alighting,
        and(eq(alighting.routeId, boarding.routeId), gt(alighting.sequence, boarding.sequence)),
      )
      .innerJoin(
        routes,
        and(
          eq(routes.id, boarding.routeId),
          eq(routes.status, 'active'),
          mode ? eq(routes.mode, mode) : undefined,
          boats ? undefined : ne(routes.mode, 'boat'),
        ),
      )
      .innerJoin(
        organizations,
        and(eq(organizations.id, routes.organizationId), eq(organizations.status, 'active')),
      )
      .innerJoin(
        routeSchedules,
        and(eq(routeSchedules.routeId, routes.id), eq(routeSchedules.active, true)),
      )
      .leftJoin(
        routeFares,
        and(
          eq(routeFares.routeId, routes.id),
          eq(routeFares.fromStopId, boarding.stopId),
          eq(routeFares.toStopId, alighting.stopId),
        ),
      )
      .where(and(eq(boarding.stopId, from), eq(alighting.stopId, to)));
    if (!rows.length) return [];

    // Service dates that can show up on `date`: a long trip left up to MAX_DAYS_BACK days before.
    // Reading only those keeps the search the same speed as the history grows.
    const dates = { from: addDays(date, -MAX_DAYS_BACK), to: date };
    const scheduleIds = rows.map((row) => row.schedule.id);
    const operatorIds = [...new Set(rows.map((row) => row.operator.id))];
    // Nothing below depends on anything else: one round trip of waiting instead of ten.
    const segments = new Map(
      rows.map((row) => [
        row.schedule.id,
        { fromSequence: row.fromSequence, toSequence: row.toSequence },
      ]),
    );
    const [stops, taken, cancelledTrips, runs, closed, official, feeList, lines, reliabilityAll] =
      await Promise.all([
        this.stops.summaries([from, to]),
        takenSeatCounts(this.database.db, scheduleIds, dates, segments),
        // Departures the operator cancelled are not offered.
        this.database.db
          .select({ scheduleId: trips.scheduleId, serviceDate: trips.serviceDate })
          .from(trips)
          .where(
            and(
              inArray(trips.scheduleId, scheduleIds),
              eq(trips.status, 'cancelled'),
              gte(trips.serviceDate, dates.from),
              lte(trips.serviceDate, dates.to),
            ),
          ),
        // The real run of each trip: a delay announced, or an early or late real departure (ADR-184).
        this.database.db
          .select({
            scheduleId: trips.scheduleId,
            serviceDate: trips.serviceDate,
            departsAt: trips.departsAt,
            departedAt: trips.departedAt,
            delayMinutes: trips.delayMinutes,
            confirmedAt: trips.confirmedAt,
            vehicleAvailability: vehicles.availability,
            vehicleActive: vehicles.active,
          })
          .from(trips)
          .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
          .where(
            and(
              inArray(trips.scheduleId, scheduleIds),
              gte(trips.serviceDate, dates.from),
              lte(trips.serviceDate, dates.to),
            ),
          ),
        // Days the line marked as no service (holidays, closed roads; ADR-085).
        closedDatesBySchedule(
          this.database.db,
          rows.map((row) => ({ id: row.schedule.id, routeId: row.route.id })),
          dates.from,
          dates.to,
        ),
        // The official fare of this stretch per vehicle type (ADR-060).
        this.officialFares.amountsFor(from, to),
        // The service fee each operator's passengers pay on top of the fare here (ADR-029).
        Promise.all(
          operatorIds.map(
            async (id) => [id, await commissionFor(this.database.db, id, from)] as const,
          ),
        ),
        lineRatings(this.database.db, operatorIds),
        reliabilityStats(this.database),
      ]);
    const cancelled = new Set(cancelledTrips.map((t) => `${t.scheduleId}:${t.serviceDate}`));
    const runOf = new Map(runs.map((r) => [`${r.scheduleId}:${r.serviceDate}`, r]));
    // The BCV rate, to compare the fare with the official one.
    const rate = official.size ? await this.officialFares.vesPerUsd() : null;
    const feeRates = new Map(feeList);
    const { byOrganization: reliability } = reliabilityAll;
    const now = Date.now();
    const departures: Departure[] = rows.flatMap((row) =>
      occurrencesOn(date, row.schedule, row.fromOffset, row.toOffset)
        // Today's earlier departures are gone: listing them only leads to "cannot be booked".
        .filter((trip) => {
          // A delayed departure is still listed, and one that left early stops being sold at the
          // stops it already passed (ADR-184).
          const run = runOf.get(`${row.schedule.id}:${trip.serviceDate}`);
          return !hasLeft(
            trip,
            now,
            run ? runShiftMs(run, row.schedule.headwayMinutes !== null) : 0,
          );
        })
        .filter((trip) => !cancelled.has(`${row.schedule.id}:${trip.serviceDate}`))
        .filter((trip) => !closed.get(row.schedule.id)?.has(trip.serviceDate))
        .map((trip) => {
          const run = runOf.get(`${row.schedule.id}:${trip.serviceDate}`);
          const vehicleUnavailable =
            Boolean(run?.vehicleAvailability && run.vehicleAvailability !== 'available') ||
            run?.vehicleActive === false;
          const operationalStatus = vehicleUnavailable
            ? ('vehicle_unavailable' as const)
            : run?.confirmedAt || !this.config.get('DEPARTURE_CONFIRMATION_REQUIRED')
              ? ('confirmed' as const)
              : ('pending' as const);
          return {
            scheduleId: row.schedule.id,
            mode: row.mode,
            scope: row.scope,
            serviceDate: trip.serviceDate,
            operator: {
              id: row.operator.id,
              type: row.operator.type,
              legalName: row.operator.legalName,
              tradeName: row.operator.tradeName,
              brandLogoUrl: row.operator.brandLogoKey
                ? `/api/v1/organizations/${row.operator.id}/brand-logo/file`
                : null,
              rating: lines.get(row.operator.id) ?? null,
              reliability: reliability.get(row.operator.id) ?? NO_HISTORY,
            },
            route: row.route,
            from: stops.get(from)!,
            to: stops.get(to)!,
            departsAt: trip.departsAt,
            arrivesAt: trip.arrivesAt,
            durationMinutes: trip.durationMinutes,
            serviceClass: row.schedule.serviceClass,
            amenities: normalizeAmenities(row.schedule.amenities),
            seats: scheduleCapacity(row.schedule),
            seatsAvailable: Math.max(
              0,
              scheduleCapacity(row.schedule) -
                (taken.get(`${row.schedule.id}:${trip.serviceDate}`) ?? 0),
            ),
            fare: row.fare?.amount && row.fare.currency ? (row.fare as Departure['fare']) : null,
            doorPickupSurcharge: row.doorPickupSurcharge,
            serviceNotice: serviceNoticeOf(row),
            operationalStatus,
            delayMinutes: run?.delayMinutes ?? null,
            liveMap: row.liveMap as LiveMapVisibility,
            officialFare: official.get(row.mode) ?? null,
            aboveOfficialFare:
              row.fare?.amount && row.fare.currency && official.has(row.mode)
                ? aboveOfficial(
                    fareInUsd(row.fare.amount, row.fare.currency, rate),
                    official.get(row.mode)!,
                  )
                : false,
            serviceFeeRate: feeRates.get(row.operator.id)!,
            headwayMinutes: row.schedule.headwayMinutes,
            lastDepartsAt: trip.lastDepartsAt,
            fillToDepart: fillToDepartOf(
              row.schedule.minPassengers,
              scheduleCapacity(row.schedule) -
                Math.max(
                  0,
                  scheduleCapacity(row.schedule) -
                    (taken.get(`${row.schedule.id}:${trip.serviceDate}`) ?? 0),
                ),
            ),
          };
        }),
    );
    // Same offset everywhere, so the ISO strings sort chronologically.
    return departures.sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  }
}

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

/** What a "sale cuando se llena" departure still needs; null for fixed-time schedules. */
export function fillToDepartOf(
  minPassengers: number | null,
  booked: number,
): Departure['fillToDepart'] {
  if (minPassengers === null) return null;
  return { minPassengers, booked, missing: Math.max(0, minPassengers - booked) };
}
