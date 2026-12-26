import { describe, expect, it } from 'vitest';
import { bearingDegrees, distanceMeters, fitRegion, nextHeading } from './map-geometry';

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
