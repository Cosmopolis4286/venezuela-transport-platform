import { describe, expect, it } from 'vitest';
import { isLate, ladderProblem, levelIndexFor } from './levels.js';

const metrics = (over: Partial<Parameters<typeof levelIndexFor>[1]> = {}) => ({
  trips: 0,
  months: 0,
  rating: { average: null, count: 0 },
  suspended: false,
  lateOnPayments: false,
  ...over,
});
const ladder = [
  { minTrips: 0, minMonths: 0, minRating: null, minRatedTrips: 0 },
  { minTrips: 50, minMonths: 1, minRating: 4.5, minRatedTrips: 10 },
  { minTrips: 200, minMonths: 6, minRating: 4.7, minRatedTrips: 30 },
];

describe('driver levels', () => {
  it('places a driver on the highest level they meet', () => {
    expect(levelIndexFor(ladder, metrics())).toBe(0);
    expect(
      levelIndexFor(ladder, metrics({ trips: 60, months: 2, rating: { average: 4.6, count: 12 } })),
    ).toBe(1);
    // Enough trips and months, but not enough ratings to count: stays below.
    expect(
      levelIndexFor(ladder, metrics({ trips: 300, months: 8, rating: { average: 4.9, count: 5 } })),
    ).toBe(0);
    expect(
      levelIndexFor(
        ladder,
        metrics({ trips: 300, months: 8, rating: { average: 4.9, count: 40 } }),
      ),
    ).toBe(2);
    expect(levelIndexFor([], metrics())).toBeNull();
  });

  it('keeps a suspended driver on the lowest level', () => {
    expect(
      levelIndexFor(
        ladder,
        metrics({ trips: 300, months: 8, rating: { average: 4.9, count: 40 }, suspended: true }),
      ),
    ).toBe(0);
  });

  it('keeps a driver who is late paying the platform on the lowest level', () => {
    const high = metrics({ trips: 300, months: 8, rating: { average: 4.9, count: 40 } });
    expect(levelIndexFor(ladder, { ...high, lateOnPayments: true })).toBe(0);
  });

  it('is late only after the grace days, without a payment inside them', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const day = 86_400_000;
    const base = {
      punctualPayments: true,
      graceDays: 2,
      owingSince: new Date(now.getTime() - 3 * day),
      lastPaymentAt: null,
      paymentWaiting: false,
    };
    expect(isLate(base, now)).toBe(true);
    expect(isLate({ ...base, owingSince: new Date(now.getTime() - 1 * day) }, now)).toBe(false);
    expect(isLate({ ...base, owingSince: null }, now)).toBe(false);
    expect(isLate({ ...base, lastPaymentAt: new Date(now.getTime() - 1 * day) }, now)).toBe(false);
    expect(isLate({ ...base, lastPaymentAt: new Date(now.getTime() - 5 * day) }, now)).toBe(true);
    expect(isLate({ ...base, paymentWaiting: true }, now)).toBe(false);
    expect(isLate({ ...base, punctualPayments: false }, now)).toBe(false);
  });

  it('rejects incoherent ladders', () => {
    const named = (n: string, r: (typeof ladder)[number]) => ({ name: n, ...r });
    expect(ladderProblem([])).toMatch(/at least one/);
    expect(ladderProblem([named('A', ladder[1]!)])).toMatch(/first level/);
    expect(ladderProblem([named('A', ladder[0]!), named('a', ladder[1]!)])).toMatch(/different/);
    expect(
      ladderProblem([named('A', ladder[0]!), named('B', ladder[2]!), named('C', ladder[1]!)]),
    ).toMatch(/at least as many/);
    expect(
      ladderProblem([named('A', ladder[0]!), named('B', { ...ladder[1]!, minRatedTrips: 0 })]),
    ).toMatch(/rated trip/);
    expect(
      ladderProblem([named('A', ladder[0]!), named('B', ladder[1]!), named('C', ladder[2]!)]),
    ).toBeNull();
  });
});
