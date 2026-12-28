import { describe, expect, it } from 'vitest';
import type { SplitRule } from '@vtp/shared-types';
import { buildUnit, splitNet, withCarry, type TripFigures } from './day-close.js';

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

const percent = (ownerPercent: string): SplitRule => ({
  mode: 'percent',
  ownerPercent,
  quotaAmount: null,
  quotaCurrency: null,
});
const quota = (quotaAmount: string, quotaCurrency: 'USD' | 'VES' = 'USD'): SplitRule => ({
  mode: 'quota',
  ownerPercent: null,
  quotaAmount,
  quotaCurrency,
});
const net = (amount: string, currency: 'USD' | 'VES' = 'USD') => [{ currency, amount }];

describe('splitNet', () => {
  it('gives the owner a share of a positive net and the driver the rest, to the cent', () => {
    expect(splitNet(net('100.00'), percent('60'), true)).toMatchObject({
      owner: net('60.00'),
      driver: net('40.00'),
    });
    // 33.33% of 10.00 is 3.333: the driver's side is rounded and the owner takes the difference.
    expect(splitNet(net('10.00'), percent('33.33'), true)).toMatchObject({
      owner: net('3.33'),
      driver: net('6.67'),
    });
    expect(splitNet(net('80.00'), percent('0'), true).owner).toEqual([]);
    expect(splitNet(net('80.00'), percent('100'), true).driver).toEqual([]);
  });

  it('leaves a loss with the owner and splits each currency on its own', () => {
    expect(splitNet(net('-12.50'), percent('60'), true)).toMatchObject({
      owner: net('-12.50'),
      driver: [],
    });
    const both = splitNet([...net('50.00'), ...net('1000.00', 'VES')], percent('50'), true);
    expect(both.owner).toEqual([...net('25.00'), ...net('500.00', 'VES')]);
    expect(both.driver).toEqual([...net('25.00'), ...net('500.00', 'VES')]);
  });

  it('pays the owner the quota on a day the vehicle ran, even when the net falls short', () => {
    expect(splitNet(net('40.00'), quota('15'), true)).toMatchObject({
      owner: net('15.00'),
      driver: net('25.00'),
    });
    expect(splitNet(net('10.00'), quota('15'), true)).toMatchObject({
      owner: net('15.00'),
      driver: net('-5.00'),
    });
    // No net in the quota currency at all: the driver owes it.
    expect(splitNet([], quota('15'), true)).toMatchObject({
      owner: net('15.00'),
      driver: net('-15.00'),
    });
  });

  it('keeps other currencies for the driver and owes no quota on a day without trips', () => {
    expect(splitNet(net('2000.00', 'VES'), quota('15'), true)).toMatchObject({
      owner: net('15.00'),
      driver: [...net('-15.00'), ...net('2000.00', 'VES')],
    });
    expect(splitNet(net('-20.00'), quota('15'), false)).toMatchObject({
      owner: [],
      driver: net('-20.00'),
    });
  });

  it('is part of the unit only when it has a rule and a vehicle', () => {
    const withTrip = [{ ...none, trip: trip(), appSales: net('100.00') }];
    expect(buildUnit(who, withTrip, [], [], percent('60')).split?.owner).toEqual(net('60.00'));
    expect(buildUnit(who, withTrip, [], []).split).toBeNull();
    expect(
      buildUnit({ vehicleId: null, plate: null, label: null }, withTrip, [], [], percent('60'))
        .split,
    ).toBeNull();
  });
});

describe('advances in the day close', () => {
  const withTrip = [{ ...none, trip: trip(), appSales: net('100.00') }];

  it('shows the advances apart and leaves the net as it was', () => {
    const unit = buildUnit(who, withTrip, [], [], null, [...net('10.00'), ...net('5.00')]);
    expect(unit.advances).toEqual(net('15.00'));
    expect(unit.net).toEqual(net('100.00'));
    expect(unit.split).toBeNull();
  });

  it('takes them off the driver share, and the driver owes what is left over', () => {
    expect(buildUnit(who, withTrip, [], [], percent('60'), net('15.00')).split).toMatchObject({
      driver: net('40.00'),
      driverBalance: net('25.00'),
    });
    expect(buildUnit(who, withTrip, [], [], percent('60'), net('55.00')).split).toMatchObject({
      driverBalance: net('-15.00'),
    });
    // An advance in a currency the driver has no share in is a debt in that currency.
    expect(
      buildUnit(who, withTrip, [], [], percent('60'), net('1000.00', 'VES')).split?.driverBalance,
    ).toEqual([...net('40.00'), ...net('-1000.00', 'VES')]);
  });
});

describe('withCarry', () => {
  const split = buildUnit(
    who,
    [{ ...none, trip: trip(), appSales: net('100.00') }],
    [],
    [],
    percent('60'),
    net('55.00'),
  ).split!;

  it('adds the earlier balance to the day and drops what comes to zero', () => {
    // Today the driver is left with 40.00 - 55.00 = -15.00; owing 20.00 from before.
    expect(withCarry(split, net('-20.00'), null)).toMatchObject({
      driverBalance: net('-15.00'),
      carried: net('-20.00'),
      accumulated: net('-35.00'),
      settledThrough: null,
    });
    expect(withCarry(split, net('15.00'), { id: 's', throughDay: '2026-12-20' })).toMatchObject({
      accumulated: [],
      settledThrough: '2026-12-20',
      settlementId: 's',
    });
    expect(withCarry(split, [], null).carried).toEqual([]);
  });
});
