import { describe, expect, it } from 'vitest';
import {
  discountedRate,
  heldReason,
  isLate,
  ladderProblem,
  levelIndexFor,
  projectNext,
} from './levels.js';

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

describe('held on the lowest level', () => {
  it('says why, suspension first', () => {
    expect(heldReason(metrics())).toBeNull();
    expect(heldReason(metrics({ lateOnPayments: true }))).toBe('late');
    expect(heldReason(metrics({ documentsOverdue: true }))).toBe('documents');
    expect(heldReason(metrics({ suspended: true, lateOnPayments: true }))).toBe('suspended');
  });

  it('an expired document keeps the driver on the first level', () => {
    const good = metrics({ trips: 300, months: 8, rating: { average: 4.9, count: 40 } });
    expect(levelIndexFor(ladder, good)).toBe(2);
    expect(levelIndexFor(ladder, { ...good, documentsOverdue: true })).toBe(0);
  });
});

describe('projectNext', () => {
  const next = { minTrips: 100, minMonths: 3, minRating: null, minRatedTrips: 0 };
  const base = metrics({ trips: 30, months: 1, joinedAt: '2026-11-01T00:00:00Z' });

  it('takes the later of the months and the trips pace', () => {
    // 56 days since joining: 30 trips is about 0.54 a day, 70 more need about 131 days; the
    // months (3, about 92 days from the 1st of November) end sooner.
    const p = projectNext(next, base, '2026-12-27')!;
    expect(p.needsRatings).toBe(false);
    expect(p.estimatedOn).toBe('2027-05-07');
  });

  it('uses the calendar when only months are missing', () => {
    const p = projectNext({ ...next, minTrips: 10 }, base, '2026-12-27')!;
    expect(p.estimatedOn).toBe('2027-02-01');
  });

  it('does not guess ratings, a held driver or one with no trips', () => {
    const rated = { ...next, minRating: 4.5, minRatedTrips: 5 };
    expect(projectNext(rated, base, '2026-12-27')).toMatchObject({ needsRatings: true });
    expect(projectNext(next, { ...base, lateOnPayments: true }, '2026-12-27')).toEqual({
      estimatedOn: null,
      needsRatings: false,
    });
    expect(projectNext(next, { ...base, trips: 0 }, '2026-12-27')?.estimatedOn).toBeNull();
  });

  it('is today when everything is met', () => {
    const done = metrics({ trips: 200, months: 6, joinedAt: '2026-01-01T00:00:00Z' });
    expect(projectNext(next, done, '2026-12-27')).toEqual({
      estimatedOn: '2026-12-27',
      needsRatings: false,
    });
  });
});

describe('commission discount', () => {
  it('takes points off the rate and never goes below zero', () => {
    expect(discountedRate('10.00', '2.00')).toBe('8.00');
    expect(discountedRate('10.00', '0.00')).toBe('10.00');
    expect(discountedRate('1.50', '5.00')).toBe('0.00');
  });

  it('asks a coherent discount on the ladder', () => {
    const level = (name: string, d: string, trips = 0) => ({
      name,
      minTrips: trips,
      minMonths: 0,
      minRating: null,
      minRatedTrips: 0,
      commissionDiscount: d,
    });
    expect(ladderProblem([level('A', '0.00'), level('B', '1.00', 10)])).toBeNull();
    expect(ladderProblem([level('A', '1.00')])).toMatch(/first level/);
    expect(
      ladderProblem([level('A', '0.00'), level('B', '3.00', 10), level('C', '2.00', 20)]),
    ).toMatch(/smaller/);
    expect(ladderProblem([level('A', '0.00'), level('B', '25.00', 10)])).toMatch(/between 0 and/);
  });
});
