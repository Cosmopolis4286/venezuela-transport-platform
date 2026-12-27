import { Injectable } from '@nestjs/common';
import {
  PLAN_MAX_TERMINALS,
  type Departure,
  type PlanRideFilter,
  type StopSummary,
  type TransportMode,
  type TripPlan,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { distanceMeters } from '../network/journeys.js';
import { SearchService } from '../network/search.service.js';
import { StopsService } from '../network/stops.service.js';
import { busPlan, rankPlans, ridePlan, sellable } from './plans.js';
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

  /** A ride to each of the nearest terminals that has a line riding the stretch, then a bus. */
  private async withRide(
    from: string,
    to: string,
    date: string,
    mode: TransportMode | undefined,
    rides: PlanRideFilter,
    now: Date,
  ): Promise<TripPlan[]> {
    const origin = (await this.stops.summaries([from])).get(from);
    if (!origin) return [];
    const near = (stop: StopSummary) =>
      typeof origin.latitude === 'number' &&
      typeof origin.longitude === 'number' &&
      typeof stop.latitude === 'number' &&
      typeof stop.longitude === 'number'
        ? distanceMeters(
            { x: origin.longitude, y: origin.latitude },
            { x: stop.longitude, y: stop.latitude },
          )
        : Infinity;
    const terminals = (await this.taxi.terminals())
      .filter((t) => t.id !== from && t.id !== to)
      .sort((a, b) => near(a) - near(b))
      .slice(0, PLAN_MAX_TERMINALS);
    const plans: TripPlan[] = [];
    for (const terminal of terminals) {
      const options = (await this.taxi.stretchOptions(from, terminal.id)).filter(
        (o) => rides === 'all' || o.mode === rides,
      );
      if (!options.length) continue;
      const zoneId = await this.taxi.zoneOf(from, terminal.id);
      const buses: Departure[] = (await this.search.departures(terminal.id, to, date, mode))
        .filter(sellable)
        .slice(0, MAX_BUSES_PER_TERMINAL);
      for (const bus of buses) {
        for (const option of options) {
          const plan = ridePlan(origin, terminal, option, bus, now, zoneId);
          if (plan) plans.push(plan);
        }
      }
    }
    return plans;
  }
}
