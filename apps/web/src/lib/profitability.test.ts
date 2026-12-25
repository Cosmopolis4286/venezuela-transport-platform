import type { TripProfitability } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { fareBelowBreakEven, filterTrips, sumMoney, totals } from './profitability';

const trip = (extra: Partial<TripProfitability>): TripProfitability => ({
  tripId: 't',
  routeName: 'A – B',
  serviceDate: '2026-12-01',
  departsAt: '2026-12-01T10:00:00Z',
  driver: null,
  earned: [],
  sharedCosts: [],
  net: [],
  atLoss: false,
  ...extra,
});

describe('profitability', () => {
  it('adds money per currency in cents, USD first', () => {
    expect(
      sumMoney([
        [{ currency: 'VES', amount: '100.00' }],
        [{ currency: 'USD', amount: '0.10' }],
        [{ currency: 'USD', amount: '0.20' }],
      ]),
    ).toEqual([
      { currency: 'USD', amount: '0.30' },
      { currency: 'VES', amount: '100.00' },
    ]);
  });

  it('totals only count the net of departures that shared costs', () => {
    const t = totals([
      trip({
        earned: [{ currency: 'USD', amount: '50.00' }],
        sharedCosts: [{ currency: 'USD', amount: '60.00' }],
        net: [{ currency: 'USD', amount: '-10.00' }],
        atLoss: true,
      }),
      trip({ earned: [{ currency: 'USD', amount: '30.00' }] }),
    ]);
    expect(t).toMatchObject({ trips: 2, withCosts: 1, atLoss: 1 });
    expect(t.earned).toEqual([{ currency: 'USD', amount: '80.00' }]);
    expect(t.net).toEqual([{ currency: 'USD', amount: '-10.00' }]);
  });

  it('filters by loss and by shared costs', () => {
    const trips = [
      trip({ tripId: 'a', atLoss: true, sharedCosts: [{ currency: 'USD', amount: '5.00' }] }),
      trip({ tripId: 'b', sharedCosts: [{ currency: 'USD', amount: '1.00' }] }),
      trip({ tripId: 'c' }),
    ];
    expect(filterTrips(trips, 'loss').map((t) => t.tripId)).toEqual(['a']);
    expect(filterTrips(trips, 'costs').map((t) => t.tripId)).toEqual(['a', 'b']);
    expect(filterTrips(trips, 'all')).toHaveLength(3);
  });

  it('flags a fare under the break-even one', () => {
    expect(fareBelowBreakEven({ currentFare: '8.00', breakEvenFare: '9.50' })).toBe(true);
    expect(fareBelowBreakEven({ currentFare: '10.00', breakEvenFare: '9.50' })).toBe(false);
    expect(fareBelowBreakEven({ currentFare: null, breakEvenFare: '9.50' })).toBe(false);
  });
});
