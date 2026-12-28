import {
  PLAN_BADGES,
  PLAN_BUFFER_MINUTES,
  PLAN_DEFAULT_RIDE_MINUTES,
  PLAN_MAX_PLANS,
  PLAN_MIN_LEAD_MINUTES,
  PLAN_PICKUP_MINUTES,
  PLAN_RIDE_DETOUR,
  PLAN_RIDE_KMH,
  PLAN_TIGHT_LEAD_MINUTES,
  toNetworkIso,
  type Departure,
  type OnDemandMode,
  type PlanBadge,
  type PlanLeg,
  type PlanRideLeg,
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
  rides: Pick<StretchOption, 'currency' | 'minFare' | 'maxFare'>[] = [],
): PlanPrice | null {
  const currency = buses[0]?.fare?.currency ?? rides[0]?.currency;
  if (!currency) return null;
  let min = 0;
  let max = 0;
  for (const bus of buses) {
    if (!bus.fare || bus.fare.currency !== currency) return null;
    min += cents(bus.fare.amount);
    max += cents(bus.fare.amount);
  }
  for (const ride of rides) {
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

/** A taxi or moto between a terminal and the place the passenger starts or ends the trip. */
export interface RideChoice {
  stop: StopSummary;
  terminal: StopSummary;
  option: StretchOption;
  zoneId: string | null;
}

const rideLeg = (
  from: StopSummary,
  to: StopSummary,
  choice: RideChoice,
  minutes: number,
  leaveBy: number,
  arrivesAt: number,
): PlanRideLeg => ({
  kind: 'ride',
  mode: choice.option.mode,
  from,
  to,
  zoneId: choice.zoneId,
  minutes,
  lines: choice.option.lines,
  currency: choice.option.currency,
  minFare: choice.option.minFare,
  maxFare: choice.option.maxFare,
  leaveBy: toNetworkIso(leaveBy),
  arrivesAt: toNetworkIso(arrivesAt),
});

/**
 * A bus with a ride before it (to the terminal it leaves from), after it (from the terminal it
 * reaches), or both. The first ride must leave early enough to arrive with `PLAN_BUFFER_MINUTES`
 * to spare; if that is already too soon, there is no plan. The last ride is asked for when the bus
 * arrives: a car takes `PLAN_PICKUP_MINUTES` to come and then the ride itself (an estimate).
 */
export function ridesPlan(
  bus: Departure,
  now: Date,
  rides: { first?: RideChoice; last?: RideChoice },
): TripPlan | null {
  const { first, last } = rides;
  const legs: PlanLeg[] = [];
  let departsAt = Date.parse(bus.departsAt);
  let lead = Infinity;
  if (first) {
    const minutes = rideMinutes(first.stop, first.terminal, first.option.mode);
    const arrival = departsAt - PLAN_BUFFER_MINUTES * MINUTE_MS;
    const leaveBy = arrival - minutes * MINUTE_MS;
    lead = (leaveBy - now.getTime()) / MINUTE_MS;
    if (lead < PLAN_MIN_LEAD_MINUTES) return null;
    legs.push(rideLeg(first.stop, first.terminal, first, minutes, leaveBy, arrival));
    departsAt = leaveBy;
  }
  legs.push({ kind: 'bus', departure: bus });
  let arrivesAt = Date.parse(bus.arrivesAt);
  if (last) {
    const minutes = rideMinutes(last.terminal, last.stop, last.option.mode);
    const asked = arrivesAt;
    arrivesAt = asked + (PLAN_PICKUP_MINUTES + minutes) * MINUTE_MS;
    legs.push(rideLeg(last.terminal, last.stop, last, minutes, asked, arrivesAt));
  }
  return {
    id: [
      first ? `ride:${first.option.mode}:${first.stop.id}>${first.terminal.id}` : null,
      busId(bus),
      last ? `ride:${last.option.mode}:${last.terminal.id}>${last.stop.id}` : null,
    ]
      .filter(Boolean)
      .join('|'),
    legs,
    departsAt: toNetworkIso(departsAt),
    arrivesAt: toNetworkIso(arrivesAt),
    totalMinutes: Math.round((arrivesAt - departsAt) / MINUTE_MS),
    price: planPrice(
      [bus],
      [first?.option, last?.option].filter((o): o is StretchOption => !!o),
    ),
    changes: legs.length - 1,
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
