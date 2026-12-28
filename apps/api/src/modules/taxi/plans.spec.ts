import type { Departure, StopSummary, StretchOption } from '@vtp/shared-types';
import {
  busPlan,
  planPrice,
  rankPlans,
  rideMinutes,
  ridesPlan,
  sellable,
  type RideChoice,
} from './plans.js';

const stop = (id: string, latitude?: number, longitude?: number): StopSummary => ({
  id,
  kind: 'terminal',
  name: id,
  city: id,
  state: 'Bolívar',
  latitude,
  longitude,
});

const bus = (over: Partial<Departure> & { amount?: string } = {}): Departure =>
  ({
    scheduleId: 's1',
    serviceDate: '2026-12-31',
    departsAt: '2026-12-31T08:00:00-04:00',
    arrivesAt: '2026-12-31T12:00:00-04:00',
    seatsAvailable: 3,
    fare: { amount: over.amount ?? '8.00', currency: 'USD' },
    serviceNotice: null,
    ...over,
  }) as Departure;

const moto: StretchOption = {
  mode: 'motorcycle',
  lines: 2,
  currency: 'USD',
  minFare: '1.50',
  maxFare: '2.50',
};
const taxi: StretchOption = { ...moto, mode: 'car', minFare: '4.00', maxFare: '5.00' };
const choice = (
  stopStop: StopSummary,
  terminal: StopSummary,
  option: StretchOption,
): RideChoice => ({ stop: stopStop, terminal, option, zoneId: null });
const now = new Date('2026-12-31T10:00:00Z'); // 06:00 in Venezuela

describe('trip plans', () => {
  it('estimates the ride from the distance, in steps of five minutes', () => {
    // About 5.6 km straight (0.05° of latitude): 7.8 km with the detour.
    expect(rideMinutes(stop('a', 8.0, -62), stop('b', 8.05, -62), 'car')).toBe(15);
    expect(rideMinutes(stop('a', 8.0, -62), stop('b', 8.05, -62), 'motorcycle')).toBe(10);
    expect(rideMinutes(stop('a'), stop('b', 8, -62), 'car')).toBe(20);
  });

  it('adds the prices and gives a range when a ride on demand is part of it', () => {
    expect(planPrice([bus()])).toEqual({ currency: 'USD', min: '8.00', max: '8.00' });
    expect(planPrice([bus(), bus({ amount: '3.50' })])).toEqual({
      currency: 'USD',
      min: '11.50',
      max: '11.50',
    });
    expect(planPrice([bus()], [moto])).toEqual({ currency: 'USD', min: '9.50', max: '10.50' });
    expect(planPrice([bus()], [{ ...moto, currency: 'VES' }])).toBeNull();
    expect(planPrice([bus({ fare: null })])).toBeNull();
  });

  it('plans a ride to the terminal with the buffer, and the time to set out', () => {
    const plan = ridesPlan(bus(), now, {
      first: choice(stop('a', 8.0, -62), stop('t', 8.05, -62), moto),
    })!;
    // 10 min ride + 30 min buffer before the 08:00 bus.
    expect(plan.departsAt).toBe('2026-12-31T07:20:00-04:00');
    expect(plan.legs[0]).toMatchObject({
      kind: 'ride',
      minutes: 10,
      arrivesAt: '2026-12-31T07:30:00-04:00',
    });
    expect(plan.totalMinutes).toBe(280);
    expect(plan.changes).toBe(1);
    expect(plan.price).toEqual({ currency: 'USD', min: '9.50', max: '10.50' });
    expect(plan.tight).toBe(false);
  });

  it('marks as tight a ride to ask for soon, and drops one with no time left', () => {
    const near = new Date('2026-12-31T11:00:00Z'); // 07:00 local: the ride must leave 07:20
    const soon = new Date('2026-12-31T11:10:00Z'); // 07:10 local
    const late = new Date('2026-12-31T11:18:00Z'); // 07:18 local: less than 5 minutes
    const first = choice(stop('a', 8.0, -62), stop('t', 8.05, -62), moto);
    expect(ridesPlan(bus(), near, { first })!.tight).toBe(true);
    expect(ridesPlan(bus(), soon, { first })!.tight).toBe(true);
    expect(ridesPlan(bus(), late, { first })).toBeNull();
  });

  it('adds a ride after the bus: asked on arrival, with the pickup and the ride, price added', () => {
    const last = choice(stop('d', 9.0, -63), stop('t2', 8.95, -63), taxi);
    const plan = ridesPlan(bus(), now, { last })!;
    // The bus arrives 12:00; a car takes 10 minutes to come and the ride is 15 (estimate).
    expect(plan.legs.map((l) => l.kind)).toEqual(['bus', 'ride']);
    expect(plan.legs[1]).toMatchObject({
      from: { id: 't2' },
      to: { id: 'd' },
      leaveBy: '2026-12-31T12:00:00-04:00',
      arrivesAt: '2026-12-31T12:25:00-04:00',
    });
    expect(plan).toMatchObject({
      departsAt: '2026-12-31T08:00:00-04:00',
      arrivesAt: '2026-12-31T12:25:00-04:00',
      totalMinutes: 265,
      changes: 1,
      tight: false,
      price: { currency: 'USD', min: '12.00', max: '13.00' },
    });
    // A ride after the bus never needs time now: the bus can be soon.
    expect(ridesPlan(bus(), new Date('2026-12-31T11:55:00Z'), { last })).not.toBeNull();
  });

  it('puts a ride on both ends of the bus', () => {
    const first = choice(stop('a', 8.0, -62), stop('t', 8.05, -62), moto);
    const last = choice(stop('d', 9.0, -63), stop('t2', 8.95, -63), taxi);
    const plan = ridesPlan(bus(), now, { first, last })!;
    expect(plan.legs.map((l) => l.kind)).toEqual(['ride', 'bus', 'ride']);
    expect(plan).toMatchObject({
      departsAt: '2026-12-31T07:20:00-04:00',
      arrivesAt: '2026-12-31T12:25:00-04:00',
      totalMinutes: 305,
      changes: 2,
      price: { currency: 'USD', min: '13.50', max: '15.50' },
    });
  });

  it('orders by arrival, drops repeats, and marks the best of each kind', () => {
    const slowCheap = busPlan([bus({ amount: '5.00', arrivesAt: '2026-12-31T14:00:00-04:00' })]);
    slowCheap.id = 'slow';
    const direct = busPlan([bus({ scheduleId: 's2' })]);
    const withRide = ridesPlan(bus(), now, {
      first: choice(stop('a', 8.0, -62), stop('t', 8.05, -62), taxi),
    })!;
    const ranked = rankPlans([slowCheap, direct, withRide, { ...direct }]);
    expect(ranked.map((p) => p.id)).toEqual([direct.id, withRide.id, 'slow']);
    const by = (id: string) => ranked.find((p) => p.id === id)!;
    expect(by(direct.id).badges).toEqual(['fastest', 'fewest_changes']);
    expect(by('slow').badges).toEqual(['cheapest']);
    expect(by(withRide.id).badges).toEqual([]);
  });

  it('gives no badges to a single plan', () => {
    expect(rankPlans([busPlan([bus()])])[0]!.badges).toEqual([]);
  });

  it('sells only departures with seats, a price and service', () => {
    expect(sellable(bus())).toBe(true);
    expect(sellable(bus({ seatsAvailable: 0 }))).toBe(false);
    expect(sellable(bus({ fare: null }))).toBe(false);
  });
});
