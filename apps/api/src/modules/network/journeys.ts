import {
  JOURNEY_MAX_WAIT_MINUTES,
  JOURNEY_MAX_WALK_METERS,
  JOURNEY_MIN_CONNECTION_MINUTES,
  JOURNEY_WALK_METERS_PER_MINUTE,
  type Departure,
  type Journey,
} from '@vtp/shared-types';

const MINUTE_MS = 60_000;

/** At most this many journeys come back, the ones arriving first. */
export const MAX_JOURNEYS = 10;

/** A departure that can be sold now: free seats, a price, and not marked as out of service. */
const bookable = (d: Departure) =>
  d.seatsAvailable > 0 && d.fare !== null && d.serviceNotice === null;

/** Transfer places tried per search: each one costs two departure searches. */
export const MAX_TRANSFER_PAIRS = 5;

export interface Point {
  x: number;
  y: number;
}

/** A place to change: arrive at `arriveId`, leave from `departId` (the same stop or a near one). */
export interface TransferPair {
  arriveId: string;
  departId: string;
  walkMeters: number;
}

/** Straight-line distance in meters between two WGS 84 points (x = longitude, y = latitude). */
export function distanceMeters(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.y - a.y) * rad;
  const dLon = (b.x - a.x) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.y * rad) * Math.cos(b.y * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Places to change vehicles (ADR-141, ADR-144): stops reached from the origin that are also stops
 * serving the destination (no walk), plus pairs of different stops no more than
 * `JOURNEY_MAX_WALK_METERS` apart (both need a location). Same-stop changes come first, then the
 * shortest walks; the origin and the destination themselves are never a transfer.
 */
export function transferPairs(
  arrivals: Iterable<string>,
  departures: Iterable<string>,
  locations: Map<string, Point>,
  excluded: string[],
): TransferPair[] {
  const skip = new Set(excluded);
  const arrive = [...new Set(arrivals)].filter((id) => !skip.has(id)).sort();
  const depart = [...new Set(departures)].filter((id) => !skip.has(id)).sort();
  const pairs: TransferPair[] = [];
  const departSet = new Set(depart);
  for (const id of arrive)
    if (departSet.has(id)) pairs.push({ arriveId: id, departId: id, walkMeters: 0 });
  for (const arriveId of arrive) {
    const from = locations.get(arriveId);
    if (!from) continue;
    for (const departId of depart) {
      const to = locations.get(departId);
      if (!to || departId === arriveId) continue;
      const walkMeters = Math.round(distanceMeters(from, to));
      if (walkMeters <= JOURNEY_MAX_WALK_METERS) pairs.push({ arriveId, departId, walkMeters });
    }
  }
  return pairs
    .sort(
      (a, b) =>
        a.walkMeters - b.walkMeters ||
        a.arriveId.localeCompare(b.arriveId) ||
        a.departId.localeCompare(b.departId),
    )
    .slice(0, MAX_TRANSFER_PAIRS);
}

/**
 * Joins the departures `from → transfer` with the departures `transfer → to` (ADR-141). For each
 * first leg only the earliest second leg that leaves at least `JOURNEY_MIN_CONNECTION_MINUTES`
 * after arrival (plus the time to walk `walkMeters` when the second leg leaves from a nearby stop,
 * ADR-144), and no more than `JOURNEY_MAX_WAIT_MINUTES`, is kept: later ones add nothing.
 * Pure: no database, so the rules are tested on their own.
 */
export function connect(first: Departure[], second: Departure[], walkMeters = 0): Journey[] {
  const minimum =
    JOURNEY_MIN_CONNECTION_MINUTES + Math.ceil(walkMeters / JOURNEY_WALK_METERS_PER_MINUTE);
  const seconds = second.filter(bookable).sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  const journeys: Journey[] = [];
  for (const leg1 of first.filter(bookable)) {
    const arrival = Date.parse(leg1.arrivesAt);
    const leg2 = seconds.find((candidate) => {
      const wait = (Date.parse(candidate.departsAt) - arrival) / MINUTE_MS;
      return wait >= minimum && wait <= JOURNEY_MAX_WAIT_MINUTES;
    });
    // Same schedule both ways would just be a direct departure.
    if (!leg2 || leg2.scheduleId === leg1.scheduleId) continue;
    journeys.push({
      id: `${leg1.scheduleId}:${leg1.serviceDate}>${leg2.scheduleId}:${leg2.serviceDate}`,
      legs: [leg1, leg2],
      transfer: leg1.to,
      transferTo: leg2.from,
      walkMeters,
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
