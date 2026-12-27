import { describe, expect, it } from 'vitest';
import { buildUnit, type TripFigures } from './day-close.js';

const trip = (over: Partial<TripFigures['trip']> = {}): TripFigures['trip'] => ({
  tripId: 't',
  departsAt: '2026-12-27T06:00:00-04:00',
  route: 'A → B',
  driver: 'Juan',
  arrived: true,
  closure: null,
  ...over,
});
const none = { appSales: [], cashExpected: [], parcelsCollected: [], parcelsPending: [] };
const who = { vehicleId: 'v', plate: 'AB123CD', label: null };

describe('buildUnit', () => {
  it('adds app sales, counted cash and collected parcels, and subtracts costs', () => {
    const unit = buildUnit(
      who,
      [
        {
          ...none,
          trip: trip(),
          appSales: [{ currency: 'USD', amount: '40.00' }],
          cashExpected: [{ currency: 'USD', amount: '25.00' }],
          parcelsCollected: [{ currency: 'USD', amount: '5.00' }],
          parcelsPending: [{ currency: 'USD', amount: '8.00' }],
        },
      ],
      [{ currency: 'USD', amount: '20.00' }],
      [{ currency: 'USD', amount: '10.00' }],
    );
    expect(unit.income).toEqual([{ currency: 'USD', amount: '70.00' }]);
    expect(unit.costs).toEqual([{ currency: 'USD', amount: '30.00' }]);
    expect(unit.net).toEqual([{ currency: 'USD', amount: '40.00' }]);
    // Pending parcels are not income yet.
    expect(unit.parcelsPending).toEqual([{ currency: 'USD', amount: '8.00' }]);
  });

  it('counts what the driver declared for a closed trip and the expected cash for an open one', () => {
    const unit = buildUnit(
      who,
      [
        {
          ...none,
          trip: trip({
            tripId: 'closed',
            closure: {
              status: 'review',
              declared: [{ currency: 'USD', amount: '18.00' }],
              discrepancies: 1,
            },
          }),
          cashExpected: [{ currency: 'USD', amount: '20.00' }],
        },
        {
          ...none,
          trip: trip({ tripId: 'open', departsAt: '2026-12-27T09:00:00-04:00' }),
          cashExpected: [{ currency: 'USD', amount: '12.00' }],
        },
      ],
      [],
      [],
    );
    expect(unit.cashExpected).toEqual([{ currency: 'USD', amount: '32.00' }]);
    expect(unit.cashCounted).toEqual([{ currency: 'USD', amount: '30.00' }]);
    expect(unit.closedTrips).toBe(1);
    expect(unit.toReview).toBe(1);
    expect(unit.trips.map((t) => t.tripId)).toEqual(['closed', 'open']);
  });

  it('does not convert currencies: a cost with no income is a negative net', () => {
    const unit = buildUnit(
      who,
      [{ ...none, trip: trip(), appSales: [{ currency: 'USD', amount: '10.00' }] }],
      [{ currency: 'VES', amount: '500.00' }],
      [],
    );
    expect(unit.net).toEqual([
      { currency: 'USD', amount: '10.00' },
      { currency: 'VES', amount: '-500.00' },
    ]);
  });
});
