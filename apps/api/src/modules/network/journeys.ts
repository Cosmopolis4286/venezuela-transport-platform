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

const minutesBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / MINUTE_MS);

const journeyId = (legs: Departure[]) =>
  legs.map((leg) => `${leg.scheduleId}:${leg.serviceDate}`).join('>');

/** A journey of one leg: the starting point that `extend` adds changes to. */
function begin(leg: Departure): Journey {
  return {
    id: journeyId([leg]),
    legs: [leg],
    changes: [],
    transfer: leg.to,
    transferTo: leg.to,
    walkMeters: 0,
    waitMinutes: 0,
    departsAt: leg.departsAt,
    arrivesAt: leg.arrivesAt,
    totalMinutes: minutesBetween(leg.departsAt, leg.arrivesAt),
    sameOperator: true,
  };
}

/**
 * Adds one more leg to a journey (ADR-141, ADR-149): the earliest of `next` that leaves at least
 * `JOURNEY_MIN_CONNECTION_MINUTES` after the last arrival (plus the time to walk `walkMeters` when
 * it leaves from a nearby stop, ADR-144), and no more than `JOURNEY_MAX_WAIT_MINUTES`; later ones
 * add nothing. The same schedule twice would just be a direct departure, and a vehicle is never
 * boarded twice. Null when no leg fits.
 */
function extend(journey: Journey, next: Departure[], walkMeters: number): Journey | null {
  const last = journey.legs[journey.legs.length - 1]!;
  const minimum =
    JOURNEY_MIN_CONNECTION_MINUTES + Math.ceil(walkMeters / JOURNEY_WALK_METERS_PER_MINUTE);
  const leg = next
    .filter(bookable)
    .sort((a, b) => a.departsAt.localeCompare(b.departsAt))
    .find((candidate) => {
      const wait = minutesBetween(last.arrivesAt, candidate.departsAt);
      return (
        wait >= minimum &&
        wait <= JOURNEY_MAX_WAIT_MINUTES &&
        !journey.legs.some((used) => used.scheduleId === candidate.scheduleId)
      );
    });
  if (!leg) return null;
  const legs = [...journey.legs, leg];
  const change = {
    at: last.to,
    to: leg.from,
    walkMeters,
    waitMinutes: minutesBetween(last.arrivesAt, leg.departsAt),
  };
  const changes = [...journey.changes, change];
  const [firstChange] = changes;
  return {
    id: journeyId(legs),
    legs,
    changes,
    transfer: firstChange!.at,
    transferTo: firstChange!.to,
    walkMeters: firstChange!.walkMeters,
    waitMinutes: firstChange!.waitMinutes,
    departsAt: journey.departsAt,
    arrivesAt: leg.arrivesAt,
    totalMinutes: minutesBetween(journey.departsAt, leg.arrivesAt),
    sameOperator: journey.sameOperator && last.operator.id === leg.operator.id,
  };
}

/**
 * Joins the departures `from → transfer` with the departures `transfer → to` (ADR-141): for each
 * first leg, the earliest second leg that fits. Pure: no database, so the rules are tested alone.
 */
export function connect(first: Departure[], second: Departure[], walkMeters = 0): Journey[] {
  return first
    .filter(bookable)
    .map((leg) => extend(begin(leg), second, walkMeters))
    .filter((journey): journey is Journey => journey !== null);
}

/** Adds a third leg to journeys of two (ADR-149): the same rules, at the second change. */
export function connectAgain(journeys: Journey[], third: Departure[]): Journey[] {
  return journeys
    .map((journey) => extend(journey, third, 0))
    .filter((journey): journey is Journey => journey !== null);
}

/** A leg in the middle of a trip with two changes: leave `fromId`, arrive `toId`. */
export interface MiddleLeg {
  fromId: string;
  toId: string;
}

/** Middle legs tried per search: each one costs three departure searches. */
export const MAX_MIDDLE_LEGS = 4;

/**
 * The middle legs of a trip with two changes (ADR-149): a stop reached from the origin (`reached`)
 * to a stop that serves the destination (`serving`), on one route (`links`: `[from, to]` pairs of
 * stops of the same route in travel order). The origin and the destination are never used, and
 * the shortest hops (fewest stops) come first.
 */
export function middleLegs(
  reached: Iterable<string>,
  serving: Iterable<string>,
  links: { fromId: string; toId: string; stopsBetween: number }[],
  excluded: string[],
): MiddleLeg[] {
  const skip = new Set(excluded);
  const start = new Set([...reached].filter((id) => !skip.has(id)));
  const end = new Set([...serving].filter((id) => !skip.has(id)));
  const seen = new Set<string>();
  return links
    .filter((l) => l.fromId !== l.toId && start.has(l.fromId) && end.has(l.toId))
    .sort(
      (a, b) =>
        a.stopsBetween - b.stopsBetween ||
        a.fromId.localeCompare(b.fromId) ||
        a.toId.localeCompare(b.toId),
    )
    .filter((l) => {
      const key = `${l.fromId}>${l.toId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_MIDDLE_LEGS)
    .map(({ fromId, toId }) => ({ fromId, toId }));
}

/** Best first: earliest arrival, then fewer changes, then fewer minutes in total; capped at `MAX_JOURNEYS`. */
export function rankJourneys(journeys: Journey[]): Journey[] {
  const unique = new Map(journeys.map((j) => [j.id, j]));
  return [...unique.values()]
    .sort(
      (a, b) =>
        a.arrivesAt.localeCompare(b.arrivesAt) ||
        a.legs.length - b.legs.length ||
        a.totalMinutes - b.totalMinutes ||
        a.departsAt.localeCompare(b.departsAt),
    )
    .slice(0, MAX_JOURNEYS);
}
