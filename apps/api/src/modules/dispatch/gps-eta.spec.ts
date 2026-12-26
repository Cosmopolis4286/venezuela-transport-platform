import { estimateGpsEta, type GpsEtaStop } from './gps-eta.js';
import { buildTrack } from './track.js';

const stops: GpsEtaStop[] = [
  { stopId: 'origin', minutesFromOrigin: 0, location: { x: 0, y: 0 } },
  { stopId: 'middle', minutesFromOrigin: 30, location: { x: 0.5, y: 0 } },
  { stopId: 'destination', minutesFromOrigin: 60, location: { x: 1, y: 0 } },
];

describe('estimateGpsEta', () => {
  it('returns a range using route progress and actual departure time', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const eta = estimateGpsEta({
      position: { x: 0.25, y: 0 },
      stops,
      destinationStopId: 'destination',
      departedAt: new Date(now.getTime() - 20 * 60_000),
      now,
    });

    expect(eta).not.toBeNull();
    expect(Date.parse(eta!.earliestAt)).toBeGreaterThan(now.getTime());
    expect(Date.parse(eta!.latestAt)).toBeGreaterThan(Date.parse(eta!.earliestAt));
  });

  it('does not estimate when the GPS fix is far from the route', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    expect(
      estimateGpsEta({
        position: { x: 0.25, y: 0.1 },
        stops,
        destinationStopId: 'destination',
        departedAt: new Date(now.getTime() - 20 * 60_000),
        now,
      }),
    ).toBeNull();
  });

  it('does not estimate when the vehicle has passed the passenger destination', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    expect(
      estimateGpsEta({
        position: { x: 1.1, y: 0 },
        stops,
        destinationStopId: 'destination',
        departedAt: new Date(now.getTime() - 70 * 60_000),
        now,
      }),
    ).toBeNull();
  });

  it('returns a short arrival window when the vehicle is near the destination', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const eta = estimateGpsEta({
      position: { x: 0.999, y: 0 },
      stops,
      destinationStopId: 'destination',
      departedAt: new Date(now.getTime() - 60 * 60_000),
      now,
    });

    expect(eta).toEqual({
      earliestAt: now.toISOString(),
      latestAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
    });
  });

  it('uses scheduled progress to disambiguate a route that crosses itself', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const crossing: GpsEtaStop[] = [
      { stopId: 'a', minutesFromOrigin: 0, location: { x: 0, y: 0 } },
      { stopId: 'b', minutesFromOrigin: 20, location: { x: 1, y: 1 } },
      { stopId: 'c', minutesFromOrigin: 40, location: { x: 0, y: 1 } },
      { stopId: 'd', minutesFromOrigin: 60, location: { x: 1, y: 0 } },
    ];
    const eta = estimateGpsEta({
      position: { x: 0.5, y: 0.5 },
      stops: crossing,
      destinationStopId: 'd',
      departedAt: new Date(now.getTime() - 55 * 60_000),
      now,
    });

    expect(eta).not.toBeNull();
    expect(Date.parse(eta!.latestAt)).toBeLessThan(now.getTime() + 30 * 60_000);
  });

  it('does not estimate when any stop before the destination has no coordinates', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    expect(
      estimateGpsEta({
        position: { x: 0.25, y: 0 },
        stops: [stops[0]!, { ...stops[1]!, location: null }, stops[2]!],
        destinationStopId: 'destination',
        departedAt: new Date(now.getTime() - 20 * 60_000),
        now,
      }),
    ).toBeNull();
  });

  it('does not estimate for invalid route timing or a destination before the origin', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    expect(
      estimateGpsEta({
        position: { x: 0.25, y: 0 },
        stops: [stops[0]!, { ...stops[1]!, minutesFromOrigin: 0 }, stops[2]!],
        destinationStopId: 'destination',
        departedAt: new Date(now.getTime() - 20 * 60_000),
        now,
      }),
    ).toBeNull();
    expect(
      estimateGpsEta({
        position: { x: 0.25, y: 0 },
        stops,
        destinationStopId: 'origin',
        departedAt: new Date(now.getTime() - 20 * 60_000),
        now,
      }),
    ).toBeNull();
  });
});

describe('estimateGpsEta along the road (ADR-304)', () => {
  // The road bends: east to a corner 0.5° away, then north 0.5°. The stops sit on it.
  const track = buildTrack([
    [0, 0],
    [0, 0.5],
    [0.5, 0.5],
  ])!;
  const bent: GpsEtaStop[] = [
    { stopId: 'origin', minutesFromOrigin: 0, location: { x: 0, y: 0 } },
    { stopId: 'corner', minutesFromOrigin: 60, location: { x: 0.5, y: 0 } },
    { stopId: 'destination', minutesFromOrigin: 120, location: { x: 0.5, y: 0.5 } },
  ];
  const now = new Date('2026-12-23T12:00:00.000Z');
  const minutesAhead = (iso: string) => (Date.parse(iso) - now.getTime()) / 60_000;

  it('measures progress by the distance driven, not the straight line between stops', () => {
    // Halfway along the second leg, 90 min after leaving, on schedule: 30 min to go.
    const eta = estimateGpsEta({
      position: { x: 0.5, y: 0.25 },
      stops: bent,
      destinationStopId: 'destination',
      departedAt: new Date(now.getTime() - 90 * 60_000),
      now,
      track,
    })!;
    expect(minutesAhead(eta.earliestAt)).toBeLessThan(30);
    expect(minutesAhead(eta.latestAt)).toBeGreaterThan(30);
    expect(minutesAhead(eta.earliestAt)).toBeGreaterThan(20);
  });

  it('counts a delay: the same place 30 minutes later is 30 minutes more to go', () => {
    const eta = estimateGpsEta({
      position: { x: 0.5, y: 0.25 },
      stops: bent,
      destinationStopId: 'destination',
      departedAt: new Date(now.getTime() - 120 * 60_000),
      now,
      track,
    })!;
    expect(minutesAhead(eta.earliestAt)).toBeGreaterThan(40);
  });

  it('is empty when the car is far from the road, and falls back when the road is not this route', () => {
    expect(
      estimateGpsEta({
        position: { x: 0.2, y: 0.3 },
        stops: bent,
        destinationStopId: 'destination',
        departedAt: new Date(now.getTime() - 90 * 60_000),
        now,
        track,
      }),
    ).toBeNull();
    // A road far from the stops is not theirs: the estimate uses the stops, as without a road.
    const elsewhere = buildTrack([
      [5, 5],
      [5, 6],
    ])!;
    const eta = estimateGpsEta({
      position: { x: 0.25, y: 0 },
      stops: bent,
      destinationStopId: 'destination',
      departedAt: new Date(now.getTime() - 30 * 60_000),
      now,
      track: elsewhere,
    });
    expect(eta).not.toBeNull();
  });
});
