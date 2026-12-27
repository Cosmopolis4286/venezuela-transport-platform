import { Injectable } from '@nestjs/common';
import {
  PLAN_MAX_TERMINALS,
  type PlanRideFilter,
  type StopSummary,
  type TransportMode,
  type TripPlan,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { distanceMeters } from '../network/journeys.js';
import { SearchService } from '../network/search.service.js';
import { StopsService } from '../network/stops.service.js';
import { busPlan, rankPlans, ridesPlan, sellable, type RideChoice } from './plans.js';
import { TaxiService } from './taxi.service.js';

/** Direct departures and journeys shown, and buses tried after each terminal. */
const MAX_DIRECT = 6;
const MAX_JOURNEYS = 5;
const MAX_BUSES_PER_TERMINAL = 6;

/**
 * The trip planner (ADR-324): the ways to go from one stop to another that a passenger can pick
 * between: buses alone, with changes, or a taxi or motorcycle taxi to a terminal and a bus from it.
 */
@Injectable()
export class PlannerService {
  constructor(
    private readonly search: SearchService,
    private readonly taxi: TaxiService,
    private readonly stops: StopsService,
  ) {}

  async plans(
    from: string,
    to: string,
    date: string,
    mode: TransportMode | undefined,
    rides: PlanRideFilter,
    now = new Date(),
  ): Promise<TripPlan[]> {
    if (from === to) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Choose different stops for origin and destination',
        400,
      );
    }
    const plans: TripPlan[] = [];
    const direct = (await this.search.departures(from, to, date, mode)).filter(sellable);
    for (const d of direct.slice(0, MAX_DIRECT)) plans.push(busPlan([d]));
    const journeys = await this.search.journeys(from, to, date, mode);
    for (const j of journeys.slice(0, MAX_JOURNEYS)) {
      if (j.legs.every(sellable)) plans.push(busPlan(j.legs));
    }
    if (rides !== 'none') plans.push(...(await this.withRide(from, to, date, mode, rides, now)));
    return rankPlans(plans);
  }

  /**
   * A ride to the nearest terminals that have a line riding the stretch, a bus between terminals,
   * and a ride from the terminal the bus reaches: every combination of the two ends that has a
   * bus (the plain bus search covers neither end on wheels).
   */
  private async withRide(
    from: string,
    to: string,
    date: string,
    mode: TransportMode | undefined,
    rides: PlanRideFilter,
    now: Date,
  ): Promise<TripPlan[]> {
    const places = await this.stops.summaries([from, to]);
    const origin = places.get(from);
    const destination = places.get(to);
    if (!origin || !destination) return [];
    const terminals = await this.taxi.terminals();
    const starts = [
      { stop: origin, first: undefined as RideChoice | undefined },
      ...(await this.choices(origin, terminals, to, rides, 'first')).map((first) => ({
        stop: first.terminal,
        first,
      })),
    ];
    const ends = [
      { stop: destination, last: undefined as RideChoice | undefined },
      ...(await this.choices(destination, terminals, from, rides, 'last')).map((last) => ({
        stop: last.terminal,
        last,
      })),
    ];
    const plans: TripPlan[] = [];
    for (const start of starts) {
      for (const end of ends) {
        // Neither end on wheels is the plain search; the same stop at both ends is no trip.
        if (!start.first && !end.last) continue;
        if (start.stop.id === end.stop.id) continue;
        const buses = (await this.search.departures(start.stop.id, end.stop.id, date, mode))
          .filter(sellable)
          .slice(0, MAX_BUSES_PER_TERMINAL);
        for (const bus of buses) {
          const plan = ridesPlan(bus, now, { first: start.first, last: end.last });
          if (plan) plans.push(plan);
        }
      }
    }
    return plans;
  }

  /** The nearest terminals to `place` (not `other`) with a ride the passenger accepts, per vehicle. */
  private async choices(
    place: StopSummary,
    terminals: StopSummary[],
    other: string,
    rides: PlanRideFilter,
    end: 'first' | 'last',
  ): Promise<RideChoice[]> {
    const near = (stop: StopSummary) =>
      typeof place.latitude === 'number' &&
      typeof place.longitude === 'number' &&
      typeof stop.latitude === 'number' &&
      typeof stop.longitude === 'number'
        ? distanceMeters(
            { x: place.longitude, y: place.latitude },
            { x: stop.longitude, y: stop.latitude },
          )
        : Infinity;
    const chosen: RideChoice[] = [];
    for (const terminal of terminals
      .filter((t) => t.id !== place.id && t.id !== other)
      .sort((a, b) => near(a) - near(b))
      .slice(0, PLAN_MAX_TERMINALS)) {
      // The ride is asked between the terminal and the place, in the direction it is made.
      const [a, b] = end === 'first' ? [place, terminal] : [terminal, place];
      const options = (await this.taxi.stretchOptions(a.id, b.id)).filter(
        (o) => rides === 'all' || o.mode === rides,
      );
      if (!options.length) continue;
      const zoneId = await this.taxi.zoneOf(a.id, b.id);
      for (const option of options) chosen.push({ stop: place, terminal, option, zoneId });
    }
    return chosen;
  }
}
