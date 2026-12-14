import type { Departure } from '@vtp/shared-types';
import { slotOfHour, sortDepartures } from './results-view';

const dep = (departsAt: string, amount: string | null, durationMinutes: number) =>
  ({
    departsAt,
    durationMinutes,
    fare: amount ? { amount, currency: 'USD' } : null,
  }) as Departure;

describe('slotOfHour', () => {
  it('splits the day', () => {
    expect([0, 5, 6, 11, 12, 17, 18, 23].map(slotOfHour)).toEqual([
      'dawn',
      'dawn',
      'morning',
      'morning',
      'afternoon',
      'afternoon',
      'night',
      'night',
    ]);
  });
});

describe('sortDepartures', () => {
  const a = dep('2026-12-14T09:00:00-04:00', '20.00', 200);
  const b = dep('2026-12-14T06:00:00-04:00', '25.00', 150);
  const c = dep('2026-12-14T07:00:00-04:00', null, 150);
  it('sorts by time, price (no price last) and duration, without touching the input', () => {
    const list = [a, b, c];
    expect(sortDepartures(list, 'early')).toEqual([b, c, a]);
    expect(sortDepartures(list, 'price')).toEqual([a, b, c]);
    expect(sortDepartures(list, 'fast')).toEqual([b, c, a]);
    expect(list).toEqual([a, b, c]);
  });
});
