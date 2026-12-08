import { describe, expect, it } from 'vitest';
import { lowFares, type FareSample } from './low-fares.js';

const ride = (i: number, amount: number, over: Partial<FareSample> = {}): FareSample => ({
  rideId: `r${i}`,
  terminalStopId: 't1',
  currency: 'USD',
  amount,
  driverUserId: 'd1',
  completedAt: new Date(2026, 11, i + 1),
  ...over,
});

describe('lowFares', () => {
  it('flags rides under half the terminal median, newest first', () => {
    const samples = [
      ride(1, 5),
      ride(2, 5),
      ride(3, 6),
      ride(4, 4),
      ride(5, 5),
      ride(6, 1),
      ride(7, 2),
    ];
    const flagged = lowFares(samples);
    expect(flagged.map((f) => f.rideId)).toEqual(['r7', 'r6']);
    expect(flagged[0]).toMatchObject({ median: 5, rides: 7 });
  });

  it('needs enough rides to have a usual price', () => {
    expect(lowFares([ride(1, 5), ride(2, 5), ride(3, 5), ride(4, 0.5)])).toEqual([]);
  });

  it('compares each terminal and currency with its own rides', () => {
    const usd = [ride(1, 5), ride(2, 5), ride(3, 5), ride(4, 5), ride(5, 5)];
    // Bolívares have another scale: 200 is normal there, not low next to 5 dollars.
    const ves = [1, 2, 3, 4, 5].map((i) => ride(10 + i, 200, { currency: 'VES' }));
    const elsewhere = [1, 2, 3, 4, 5].map((i) => ride(20 + i, 1, { terminalStopId: 't2' }));
    expect(lowFares([...usd, ...ves, ...elsewhere])).toEqual([]);
  });
});
