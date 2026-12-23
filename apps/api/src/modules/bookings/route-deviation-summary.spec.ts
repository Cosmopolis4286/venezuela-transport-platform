import { summarizeRouteDeviations } from './route-deviation-summary.js';

describe('summarizeRouteDeviations', () => {
  it('groups episodes by trip and keeps the greatest distance and newest episode', () => {
    const summary = summarizeRouteDeviations([
      {
        tripId: 'trip-a',
        startedAt: new Date('2026-12-20T10:00:00Z'),
        lastSeenAt: new Date('2026-12-20T10:05:00Z'),
        endedAt: new Date('2026-12-20T10:06:00Z'),
        maxMeters: 850,
      },
      {
        tripId: 'trip-b',
        startedAt: new Date('2026-12-20T11:00:00Z'),
        lastSeenAt: new Date('2026-12-20T11:02:00Z'),
        endedAt: null,
        maxMeters: 1_200,
      },
      {
        tripId: 'trip-a',
        startedAt: new Date('2026-12-20T12:00:00Z'),
        lastSeenAt: new Date('2026-12-20T12:04:00Z'),
        endedAt: null,
        maxMeters: 620,
      },
    ]);

    expect(summary.get('trip-a')).toEqual({
      episodes: 2,
      maxMeters: 850,
      latest: {
        startedAt: '2026-12-20T12:00:00.000Z',
        lastSeenAt: '2026-12-20T12:04:00.000Z',
        endedAt: null,
      },
    });
    expect(summary.get('trip-b')?.episodes).toBe(1);
  });

  it('returns an empty map when no GPS deviations were recorded', () => {
    expect(summarizeRouteDeviations([])).toEqual(new Map());
  });
});
