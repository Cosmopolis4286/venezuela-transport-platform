import { describe, expect, it } from 'vitest';
import {
  bearingDegrees,
  clusterMarkers,
  distanceMeters,
  fitRegion,
  nextHeading,
} from './map-geometry';

describe('fitRegion', () => {
  it('centers the points and keeps a minimum zoom', () => {
    const region = fitRegion(
      [
        { latitude: 8, longitude: -62 },
        { latitude: 8.1, longitude: -62.2 },
      ],
      0.5,
      0.02,
    );
    expect(region.latitude).toBeCloseTo(8.05);
    expect(region.longitude).toBeCloseTo(-62.1);
    expect(region.latitudeDelta).toBeCloseTo(0.15);
    expect(fitRegion([{ latitude: 8, longitude: -62 }], 0.5, 0.02).latitudeDelta).toBe(0.02);
  });
});

describe('bearing', () => {
  const origin = { latitude: 8, longitude: -62 };
  it('points to the compass direction of the move', () => {
    expect(bearingDegrees(origin, { latitude: 8.01, longitude: -62 })).toBeCloseTo(0, 0);
    expect(bearingDegrees(origin, { latitude: 8, longitude: -61.99 })).toBeCloseTo(90, 0);
    expect(bearingDegrees(origin, { latitude: 7.99, longitude: -62 })).toBeCloseTo(180, 0);
    expect(bearingDegrees(origin, { latitude: 8, longitude: -62.01 })).toBeCloseTo(270, 0);
  });
  it('measures meters', () => {
    expect(distanceMeters(origin, { latitude: 8.001, longitude: -62 })).toBeGreaterThan(100);
  });
});

describe('nextHeading', () => {
  const at = { latitude: 8, longitude: -62 };
  it('starts at north and follows real moves', () => {
    expect(nextHeading(undefined, at)).toBe(0);
    const east = nextHeading({ position: at, heading: 0 }, { latitude: 8, longitude: -61.99 });
    expect(east).toBeCloseTo(90, 0);
  });
  it('keeps the heading when the car barely moved', () => {
    expect(nextHeading({ position: at, heading: 123 }, { latitude: 8.00001, longitude: -62 })).toBe(
      123,
    );
  });
});

describe('clusterMarkers', () => {
  const car = (id: string, latitude: number, longitude: number) => ({ id, latitude, longitude });

  it('leaves lone cars alone and merges a crowd into one point at its center', () => {
    const { singles, clusters } = clusterMarkers(
      [car('a', 8.001, -62.001), car('b', 8.003, -62.003), car('c', 9.5, -61.5)],
      0.1,
    );
    expect(singles.map((m) => m.id)).toEqual(['c']);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]!.members.map((m) => m.id)).toEqual(['a', 'b']);
    expect(clusters[0]!.latitude).toBeCloseTo(8.002);
    expect(clusters[0]!.longitude).toBeCloseTo(-62.002);
  });

  it('separates the same cars when zoomed in (smaller cells)', () => {
    const cars = [car('a', 8.001, -62.001), car('b', 8.003, -62.003)];
    expect(clusterMarkers(cars, 0.1).clusters).toHaveLength(1);
    const zoomed = clusterMarkers(cars, 0.0005);
    expect(zoomed.clusters).toHaveLength(0);
    expect(zoomed.singles).toHaveLength(2);
  });

  it('is stable: the same input groups the same way', () => {
    const cars = Array.from({ length: 30 }, (_, i) =>
      car(`c${i}`, 8 + (i % 5) * 0.01, -62 + (i % 3) * 0.01),
    );
    expect(clusterMarkers(cars, 0.05)).toEqual(clusterMarkers(cars, 0.05));
  });
});
