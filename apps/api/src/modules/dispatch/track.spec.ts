import { describe, expect, it } from 'vitest';
import { buildTrack, projectOnTrack } from './track.js';

// A road that goes east 0.1° and then north 0.1° (an "L"), in stored [lat, lng] order.
const L: [number, number][] = [
  [8, -62],
  [8, -61.9],
  [8.1, -61.9],
];

describe('buildTrack', () => {
  it('needs a line, and accumulates the distance driven', () => {
    expect(buildTrack([[8, -62]])).toBeNull();
    const track = buildTrack(L)!;
    expect(track.points[0]).toEqual({ x: -62, y: 8 });
    expect(track.along[0]).toBe(0);
    // 0.1° of longitude at 8° N is about 11.0 km, and 0.1° of latitude about 11.1 km.
    expect(track.along[1]).toBeGreaterThan(10_900);
    expect(track.along[1]).toBeLessThan(11_200);
    expect(track.along[2]! - track.along[1]!).toBeGreaterThan(11_000);
  });
});

describe('projectOnTrack', () => {
  it('says how far along and how far off', () => {
    const track = buildTrack(L)!;
    const onCorner = projectOnTrack(track, { x: -61.9, y: 8 });
    expect(onCorner.offMeters).toBeLessThan(1);
    expect(onCorner.alongMeters).toBeCloseTo(track.along[1]!, -1);
    // A point beside the second leg: along is past the corner, off is the side distance.
    const beside = projectOnTrack(track, { x: -61.89, y: 8.05 });
    expect(beside.alongMeters).toBeGreaterThan(track.along[1]!);
    expect(beside.offMeters).toBeGreaterThan(1_000);
    expect(beside.offMeters).toBeLessThan(1_200);
  });
});
