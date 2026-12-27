import type { Currency, Departure, StopSummary } from './network.js';
import type { OnDemandMode } from './taxi.js';

// --- Trip planner (ADR-324) --------------------------------------------------------------------

/** Minutes to spare at the terminal between the ride arriving and the bus leaving. */
export const PLAN_BUFFER_MINUTES = 30;
/** A ride that must leave sooner than this from now is not offered: there is no time to get one. */
export const PLAN_MIN_LEAD_MINUTES = 5;
/** A taxi or moto asked for at a terminal takes about this long to come. */
export const PLAN_PICKUP_MINUTES = 10;
/** Leaving with less than this from now is shown as "tight". */
export const PLAN_TIGHT_LEAD_MINUTES = 30;
/** At most this many plans come back. */
export const PLAN_MAX_PLANS = 12;
/** Terminals tried at each end of the trip, nearest first: each one costs a search. */
export const PLAN_MAX_TERMINALS = 3;
/** Rides are estimated: straight line times this detour, at an average speed per vehicle. */
export const PLAN_RIDE_DETOUR = 1.4;
export const PLAN_RIDE_KMH: Record<OnDemandMode, number> = { car: 35, motorcycle: 40 };
/** When a stop has no coordinates the ride is assumed to take this long. */
export const PLAN_DEFAULT_RIDE_MINUTES = 20;

/** Which rides to the terminal the passenger accepts; `none`: buses only. */
export const PLAN_RIDE_FILTERS = ['all', 'car', 'motorcycle', 'none'] as const;
export type PlanRideFilter = (typeof PLAN_RIDE_FILTERS)[number];

/**
 * A taxi or motorcycle taxi between the origin and a terminal, or between a terminal and the
 * destination: on demand, so time and price are estimates (ADR-324, ADR-326).
 */
export interface PlanRideLeg {
  kind: 'ride';
  mode: OnDemandMode;
  from: StopSummary;
  to: StopSummary;
  /** The zone both stops belong to, for asking for the ride (ADR-028). */
  zoneId: string | null;
  /** Estimated minutes on the road. */
  minutes: number;
  /** Lines that ride this stretch and the range of their fares. */
  lines: number;
  currency: Currency;
  minFare: string;
  maxFare: string;
  /**
   * When to ask for the ride: the latest time to reach the terminal with the buffer to spare, or
   * (a ride after the bus) the bus's arrival.
   */
  leaveBy: string;
  /** Estimated arrival at the terminal, or at the destination for a ride after the bus. */
  arrivesAt: string;
}

/** An ordinary departure, booked on its own. */
export interface PlanBusLeg {
  kind: 'bus';
  departure: Departure;
}

export type PlanLeg = PlanRideLeg | PlanBusLeg;

export const PLAN_BADGES = ['fastest', 'cheapest', 'fewest_changes'] as const;
export type PlanBadge = (typeof PLAN_BADGES)[number];

/** What the whole plan costs; a range when a ride on demand is part of it. */
export interface PlanPrice {
  currency: Currency;
  min: string;
  max: string;
}

/**
 * `GET /search/plans`: ways to make the trip, ordered by arrival. Each leg is booked, paid and
 * ticketed on its own; a plan is only a suggestion (ADR-324).
 */
export interface TripPlan {
  /** Stable for the same legs. */
  id: string;
  legs: PlanLeg[];
  /** When the passenger must set out: the ride's `leaveBy`, or the first bus. */
  departsAt: string;
  arrivesAt: string;
  /** From `departsAt` to `arrivesAt`, waiting included. */
  totalMinutes: number;
  /** Null when the legs are priced in different currencies, or a bus leg has no fare. */
  price: PlanPrice | null;
  /** Times the passenger changes vehicle. */
  changes: number;
  /** The plan starts with a ride that must be asked for soon (`PLAN_TIGHT_LEAD_MINUTES`). */
  tight: boolean;
  badges: PlanBadge[];
}

/** How the plans can be ordered by the passenger: the API's order is by arrival. */
export const PLAN_SORTS = ['arrival', 'fastest', 'cheapest', 'fewest_changes'] as const;
export type PlanSort = (typeof PLAN_SORTS)[number];

const lowestPrice = (p: TripPlan) => (p.price ? Number(p.price.min) : Infinity);

/** A new list in the order asked; ties keep the order of arrival. */
export function sortPlans(plans: TripPlan[], by: PlanSort): TripPlan[] {
  const key: Record<PlanSort, (p: TripPlan) => number> = {
    arrival: () => 0,
    fastest: (p) => p.totalMinutes,
    cheapest: lowestPrice,
    fewest_changes: (p) => p.changes * 100_000 + p.totalMinutes,
  };
  return plans
    .map((plan, index) => ({ plan, index }))
    .sort((a, b) => key[by](a.plan) - key[by](b.plan) || a.index - b.index)
    .map(({ plan }) => plan);
}
