import {
  PLAN_BADGES,
  PLAN_BUFFER_MINUTES,
  PLAN_DEFAULT_RIDE_MINUTES,
  PLAN_MAX_PLANS,
  PLAN_MIN_LEAD_MINUTES,
  PLAN_RIDE_DETOUR,
  PLAN_RIDE_KMH,
  PLAN_TIGHT_LEAD_MINUTES,
  toNetworkIso,
  type Departure,
  type OnDemandMode,
  type PlanBadge,
  type PlanPrice,
  type StretchOption,
  type StopSummary,
  type TripPlan,
} from '@vtp/shared-types';
import { distanceMeters } from '../network/journeys.js';

const MINUTE_MS = 60_000;

/** A departure that can be sold now: free seats, a price, and not marked as out of service. */
export const sellable = (d: Departure) =>
  d.seatsAvailable > 0 && d.fare !== null && d.serviceNotice === null;

const cents = (amount: string) => Math.round(Number(amount) * 100);
const money = (value: number) => (value / 100).toFixed(2);

/** Minutes of a ride between two stops: straight line, a detour and an average speed. */
export function rideMinutes(from: StopSummary, to: StopSummary, mode: OnDemandMode): number {
  if (
    typeof from.latitude !== 'number' ||
    typeof from.longitude !== 'number' ||
    typeof to.latitude !== 'number' ||
    typeof to.longitude !== 'number'
  ) {
    return PLAN_DEFAULT_RIDE_MINUTES;
  }
  const meters = distanceMeters(
    { x: from.longitude, y: from.latitude },
    { x: to.longitude, y: to.latitude },
  );
  const minutes = (meters * PLAN_RIDE_DETOUR) / ((PLAN_RIDE_KMH[mode] * 1000) / 60);
  return Math.max(5, Math.round(minutes / 5) * 5);
}

/** The cost of the legs: every leg in one currency and priced; a range when a ride has one. */
export function planPrice(
  buses: Departure[],
  ride?: Pick<StretchOption, 'currency' | 'minFare' | 'maxFare'>,
): PlanPrice | null {
  const currency = buses[0]?.fare?.currency ?? ride?.currency;
  if (!currency) return null;
  let min = 0;
  let max = 0;
  for (const bus of buses) {
    if (!bus.fare || bus.fare.currency !== currency) return null;
    min += cents(bus.fare.amount);
    max += cents(bus.fare.amount);
  }
  if (ride) {
    if (ride.currency !== currency) return null;
    min += cents(ride.minFare);
    max += cents(ride.maxFare);
  }
  return { currency, min: money(min), max: money(max) };
}

const busId = (d: Departure) => `${d.scheduleId}:${d.serviceDate}`;

/** Buses only: one departure, or a journey with changes. */
export function busPlan(buses: Departure[]): TripPlan {
  const first = buses[0]!;
  const last = buses[buses.length - 1]!;
  return {
    id: buses.map(busId).join('>'),
    legs: buses.map((departure) => ({ kind: 'bus', departure })),
    departsAt: first.departsAt,
    arrivesAt: last.arrivesAt,
    totalMinutes: Math.round(
      (Date.parse(last.arrivesAt) - Date.parse(first.departsAt)) / MINUTE_MS,
    ),
    price: planPrice(buses),
    changes: buses.length - 1,
    tight: false,
    badges: [],
  };
}

/**
 * A ride to the terminal and then the bus from it. The ride must leave early enough to arrive with
 * `PLAN_BUFFER_MINUTES` to spare; if that is already too soon, there is no plan.
 */
export function ridePlan(
  from: StopSummary,
  terminal: StopSummary,
  option: StretchOption,
  bus: Departure,
  now: Date,
  zoneId: string | null = null,
): TripPlan | null {
  const minutes = rideMinutes(from, terminal, option.mode);
  const arrival = Date.parse(bus.departsAt) - PLAN_BUFFER_MINUTES * MINUTE_MS;
  const leaveBy = arrival - minutes * MINUTE_MS;
  const lead = (leaveBy - now.getTime()) / MINUTE_MS;
  if (lead < PLAN_MIN_LEAD_MINUTES) return null;
  return {
    id: `ride:${option.mode}:${from.id}>${terminal.id}|${busId(bus)}`,
    legs: [
      {
        kind: 'ride',
        mode: option.mode,
        from,
        to: terminal,
        zoneId,
        minutes,
        lines: option.lines,
        currency: option.currency,
        minFare: option.minFare,
        maxFare: option.maxFare,
        leaveBy: toNetworkIso(leaveBy),
        arrivesAt: toNetworkIso(arrival),
      },
      { kind: 'bus', departure: bus },
    ],
    departsAt: toNetworkIso(leaveBy),
    arrivesAt: bus.arrivesAt,
    totalMinutes: Math.round((Date.parse(bus.arrivesAt) - leaveBy) / MINUTE_MS),
    price: planPrice([bus], option),
    changes: 1,
    tight: lead < PLAN_TIGHT_LEAD_MINUTES,
    badges: [],
  };
}

/** Earliest arrival first, then the cheaper; the same legs once; at most `PLAN_MAX_PLANS`. */
export function rankPlans(plans: TripPlan[]): TripPlan[] {
  const unique = [...new Map(plans.map((p) => [p.id, p])).values()];
  const lowest = (p: TripPlan) => (p.price ? Number(p.price.min) : Infinity);
  const ranked = unique
    .sort(
      (a, b) =>
        Date.parse(a.arrivesAt) - Date.parse(b.arrivesAt) ||
        lowest(a) - lowest(b) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, PLAN_MAX_PLANS);
  return withBadges(ranked);
}

/** The best of each kind, only when there is something to compare with. */
export function withBadges(plans: TripPlan[]): TripPlan[] {
  if (plans.length < 2) return plans;
  const best = (score: (p: TripPlan) => number): TripPlan | undefined => {
    const scores = plans.map(score);
    const top = Math.min(...scores);
    return top === Infinity ? undefined : plans[scores.indexOf(top)];
  };
  const winners: Record<PlanBadge, TripPlan | undefined> = {
    fastest: best((p) => p.totalMinutes),
    cheapest: best((p) => (p.price ? Number(p.price.min) : Infinity)),
    fewest_changes: best((p) => p.changes * 100_000 + p.totalMinutes),
  };
  return plans.map((p) => ({
    ...p,
    badges: PLAN_BADGES.filter((badge) => winners[badge] === p),
  }));
}
