import { describe, expect, it } from 'vitest';
import { summarizePunctuality, type PunctualityStop, type PunctualityTrip } from './punctuality.js';

const at = (time: string) => new Date(`2026-12-01T${time}:00-04:00`);
const stops: PunctualityStop[] = [
  { routeId: 'r', stopId: 'a', stopName: 'Origen', sequence: 0, minutesFromOrigin: 0 },
  { routeId: 'r', stopId: 'b', stopName: 'Medio', sequence: 1, minutesFromOrigin: 60 },
  { routeId: 'r', stopId: 'c', stopName: 'Final', sequence: 2, minutesFromOrigin: 120 },
];
const trip = (id: string, departed: string, arrived: string | null): PunctualityTrip => ({
  tripId: id,
  routeId: 'r',
  routeName: 'Ruta',
  departsAt: at('08:00'),
  departedAt: at(departed),
  arrivedAt: arrived ? at(arrived) : null,
});

describe('summarizePunctuality', () => {
  it('measures the departure and each marked stop against the schedule', () => {
    const [route] = summarizePunctuality(
      [trip('t1', '08:05', '10:30'), trip('t2', '08:30', null)],
      stops,
      [
        { tripId: 't1', stopId: 'b', arrivedAt: at('09:02') },
        { tripId: 't2', stopId: 'b', arrivedAt: at('08:50') },
      ],
    );
    // Left 5 and 30 minutes late: one on time (tolerance 10), average 18 (17.5 rounds up).
    expect(route).toMatchObject({
      departures: 2,
      onTime: 1,
      avgDelayMinutes: 18,
      worstDelayMinutes: 30,
    });
    const [middle, last] = route!.stops;
    // Medio: +2 and -10 minutes (early counts as on time).
    expect(middle).toMatchObject({
      stop: { id: 'b', name: 'Medio' },
      measured: 2,
      onTime: 2,
      avgDelayMinutes: -4,
      worstDelayMinutes: 2,
    });
    // Final: only t1 marked its arrival (30 minutes late); t2 said nothing, so it is not counted.
    expect(last).toMatchObject({ measured: 1, onTime: 0, avgDelayMinutes: 30 });
  });

  it('leaves out stops nobody marked and trips of other routes stay apart', () => {
    const other: PunctualityTrip = {
      ...trip('t3', '08:00', null),
      routeId: 'x',
      routeName: 'Otra',
    };
    const result = summarizePunctuality([trip('t1', '08:00', null), other], stops, []);
    expect(result.map((r) => r.route.name)).toEqual(['Otra', 'Ruta']);
    expect(result[1]!.stops).toEqual([]);
  });

  it('is empty without trips', () => {
    expect(summarizePunctuality([], stops, [])).toEqual([]);
  });
});
