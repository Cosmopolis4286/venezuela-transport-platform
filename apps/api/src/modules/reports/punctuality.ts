import { PUNCTUAL_TOLERANCE_MINUTES, type RoutePunctuality } from '@vtp/shared-types';

/** A trip that left, with what its drivers marked along the way (ADR-156). */
export interface PunctualityTrip {
  tripId: string;
  routeId: string;
  routeName: string;
  departsAt: Date;
  departedAt: Date;
  arrivedAt: Date | null;
}

export interface PunctualityStop {
  routeId: string;
  stopId: string;
  stopName: string;
  sequence: number;
  minutesFromOrigin: number;
}

export interface PunctualityArrival {
  tripId: string;
  stopId: string;
  arrivedAt: Date;
}

const MINUTE = 60_000;

interface Tally {
  count: number;
  onTime: number;
  total: number;
  worst: number;
}

const tally = (): Tally => ({ count: 0, onTime: 0, total: 0, worst: Number.NEGATIVE_INFINITY });

function add(t: Tally, delay: number) {
  t.count += 1;
  t.total += delay;
  t.worst = Math.max(t.worst, delay);
  if (delay <= PUNCTUAL_TOLERANCE_MINUTES) t.onTime += 1;
}

const figures = (t: Tally) => ({
  onTime: t.onTime,
  avgDelayMinutes: Math.round(t.total / t.count),
  worstDelayMinutes: Math.round(t.worst),
});

/**
 * Minutes after the schedule at the origin (the departure) and at each later stop (the driver's
 * "Llegué"; the last stop also counts the trip's arrival), by route. Pure so it can be tested.
 * Only what was marked counts: a trip nobody marked says nothing about the stop, so a company
 * is never judged on missing data.
 */
export function summarizePunctuality(
  trips: PunctualityTrip[],
  routeStops: PunctualityStop[],
  arrivals: PunctualityArrival[],
): RoutePunctuality[] {
  const stopsOf = new Map<string, PunctualityStop[]>();
  for (const stop of [...routeStops].sort((a, b) => a.sequence - b.sequence)) {
    stopsOf.set(stop.routeId, [...(stopsOf.get(stop.routeId) ?? []), stop]);
  }
  const arrivalOf = new Map<string, Date>();
  for (const a of arrivals) arrivalOf.set(`${a.tripId}:${a.stopId}`, a.arrivedAt);

  const byRoute = new Map<
    string,
    { name: string; departure: Tally; stops: Map<string, { name: string; tally: Tally }> }
  >();
  for (const trip of trips) {
    const entry = byRoute.get(trip.routeId) ?? {
      name: trip.routeName,
      departure: tally(),
      stops: new Map(),
    };
    byRoute.set(trip.routeId, entry);
    add(entry.departure, (trip.departedAt.getTime() - trip.departsAt.getTime()) / MINUTE);

    const stops = stopsOf.get(trip.routeId) ?? [];
    stops.forEach((stop, index) => {
      if (stop.sequence === 0) return; // the origin is the departure above
      const marked =
        arrivalOf.get(`${trip.tripId}:${stop.stopId}`) ??
        (index === stops.length - 1 ? trip.arrivedAt : null);
      if (!marked) return;
      const scheduled = trip.departsAt.getTime() + stop.minutesFromOrigin * MINUTE;
      const slot = entry.stops.get(stop.stopId) ?? { name: stop.stopName, tally: tally() };
      entry.stops.set(stop.stopId, slot);
      add(slot.tally, (marked.getTime() - scheduled) / MINUTE);
    });
  }

  return [...byRoute.entries()]
    .map(([routeId, entry]) => ({
      route: { id: routeId, name: entry.name },
      departures: entry.departure.count,
      ...figures(entry.departure),
      stops: (stopsOf.get(routeId) ?? [])
        .filter((stop) => entry.stops.has(stop.stopId))
        .map((stop) => {
          const slot = entry.stops.get(stop.stopId)!;
          return {
            stop: { id: stop.stopId, name: slot.name },
            measured: slot.tally.count,
            ...figures(slot.tally),
          };
        }),
    }))
    .sort((a, b) => a.route.name.localeCompare(b.route.name, 'es'));
}
