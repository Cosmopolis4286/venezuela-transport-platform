import {
  JOURNEY_MAX_WAIT_MINUTES,
  JOURNEY_MIN_CONNECTION_MINUTES,
  type Departure,
  type Journey,
} from '@vtp/shared-types';

const MINUTE_MS = 60_000;

/** At most this many journeys come back, the ones arriving first. */
export const MAX_JOURNEYS = 10;

/** A departure that can be sold now: free seats, a price, and not marked as out of service. */
const bookable = (d: Departure) =>
  d.seatsAvailable > 0 && d.fare !== null && d.serviceNotice === null;

/**
 * Joins the departures `from → transfer` with the departures `transfer → to` (ADR-140). For each
 * first leg only the earliest second leg that leaves at least `JOURNEY_MIN_CONNECTION_MINUTES`
 * after arrival (and no more than `JOURNEY_MAX_WAIT_MINUTES`) is kept: later ones add nothing.
 * Pure: no database, so the rules are tested on their own.
 */
export function connect(first: Departure[], second: Departure[]): Journey[] {
  const seconds = second.filter(bookable).sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  const journeys: Journey[] = [];
  for (const leg1 of first.filter(bookable)) {
    const arrival = Date.parse(leg1.arrivesAt);
    const leg2 = seconds.find((candidate) => {
      const wait = (Date.parse(candidate.departsAt) - arrival) / MINUTE_MS;
      return wait >= JOURNEY_MIN_CONNECTION_MINUTES && wait <= JOURNEY_MAX_WAIT_MINUTES;
    });
    // Same schedule both ways would just be a direct departure.
    if (!leg2 || leg2.scheduleId === leg1.scheduleId) continue;
    journeys.push({
      id: `${leg1.scheduleId}:${leg1.serviceDate}>${leg2.scheduleId}:${leg2.serviceDate}`,
      legs: [leg1, leg2],
      transfer: leg1.to,
      waitMinutes: Math.round((Date.parse(leg2.departsAt) - arrival) / MINUTE_MS),
      departsAt: leg1.departsAt,
      arrivesAt: leg2.arrivesAt,
      totalMinutes: Math.round(
        (Date.parse(leg2.arrivesAt) - Date.parse(leg1.departsAt)) / MINUTE_MS,
      ),
      sameOperator: leg1.operator.id === leg2.operator.id,
    });
  }
  return journeys;
}

/** Best first: earliest arrival, then fewer minutes in total; capped at `MAX_JOURNEYS`. */
export function rankJourneys(journeys: Journey[]): Journey[] {
  const unique = new Map(journeys.map((j) => [j.id, j]));
  return [...unique.values()]
    .sort(
      (a, b) =>
        a.arrivesAt.localeCompare(b.arrivesAt) ||
        a.totalMinutes - b.totalMinutes ||
        a.departsAt.localeCompare(b.departsAt),
    )
    .slice(0, MAX_JOURNEYS);
}
