import { describe, expect, it } from 'vitest';
import { emptySeatCents, emptySeatsOf, isEmptySeatsPercent } from './empty-seats.js';

describe('empty seats', () => {
  it('prices each seat as a percentage of the fare, rounded to the cent', () => {
    expect(emptySeatCents(800, 100)).toBe(800);
    expect(emptySeatCents(800, 50)).toBe(400);
    expect(emptySeatCents(333, 75)).toBe(250);
  });

  it('accepts only whole percentages from 50 to 100', () => {
    expect([49, 50, 75, 100, 101, 99.5].map(isEmptySeatsPercent)).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(isEmptySeatsPercent('80')).toBe(false);
  });

  it('lists the free seats in seat order and offers none on a bus', () => {
    expect(emptySeatsOf(['1', '2', '3', '4', '5'], ['2', '5'])).toEqual(['1', '3', '4']);
    expect(emptySeatsOf(['1', '2'], ['1', '2'])).toEqual([]);
    const bus = Array.from({ length: 40 }, (_, i) => String(i + 1));
    expect(emptySeatsOf(bus, [])).toEqual([]);
  });
});
