import { describe, expect, it } from 'vitest';
import { isAvailabilityNight, publicAvailability, roundToGrid } from './live-map.js';

const near = (latitude: number, longitude: number) => ({ latitude, longitude });

describe('public availability', () => {
  it('rounds to about 550 m', () => {
    expect(roundToGrid(8.37249)).toBe(8.37);
    expect(roundToGrid(-62.6421)).toBe(-62.64);
  });

  it('shows only the count at night and when there are few drivers', () => {
    const two = [near(8.371, -62.641), near(8.372, -62.642)];
    expect(publicAvailability('s', two, 22)).toEqual({
      stopId: 's',
      count: 2,
      points: [],
      hidden: 'night',
    });
    expect(publicAvailability('s', two.slice(0, 1), 12)).toEqual({
      stopId: 's',
      count: 1,
      points: [],
      hidden: 'few',
    });
    expect(publicAvailability('s', [], 12)).toEqual({
      stopId: 's',
      count: 0,
      points: [],
      hidden: null,
    });
  });

  it('merges drivers that fall in the same cell and never returns exact positions', () => {
    const result = publicAvailability(
      's',
      [near(8.3711, -62.6411), near(8.3722, -62.6419), near(8.45, -62.7)],
      12,
    );
    expect(result.count).toBe(3);
    expect(result.points).toHaveLength(2);
    expect(result.points).not.toContainEqual(near(8.3711, -62.6411));
    expect(result.hidden).toBeNull();
  });

  it('knows the night window', () => {
    expect([4, 5, 12, 20, 21, 23].map(isAvailabilityNight)).toEqual([
      true,
      false,
      false,
      false,
      true,
      true,
    ]);
  });
});
