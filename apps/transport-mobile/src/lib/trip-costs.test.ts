import type { DriverExpense } from '@vtp/shared-types';
import { costsByTrip, tripPickerLabel } from './trip-costs';

const expense = (over: Partial<DriverExpense>): DriverExpense => ({
  id: Math.random().toString(),
  kind: 'fuel',
  amount: '10.00',
  currency: 'USD',
  spentOn: '2026-12-20',
  note: null,
  trip: null,
  sharedWithOrganization: false,
  ...over,
});
const a = { id: 'a', label: 'Caracas → Mérida', departsAt: '2026-12-20T10:00:00.000Z' };
const b = { id: 'b', label: 'Mérida → Caracas', departsAt: '2026-12-21T10:00:00.000Z' };

describe('costsByTrip', () => {
  it('adds the costs of each departure by currency and ignores those without one', () => {
    const result = costsByTrip([
      expense({ trip: a, amount: '12.50' }),
      expense({ trip: a, amount: '3.25', sharedWithOrganization: true }),
      expense({ trip: a, amount: '400', currency: 'VES' }),
      expense({ trip: b, amount: '8' }),
      expense({ amount: '99' }),
    ]);
    expect(result.map((r) => r.trip.id)).toEqual(['b', 'a']);
    expect(result[1]!.totals).toEqual([
      { currency: 'USD', amount: '15.75' },
      { currency: 'VES', amount: '400.00' },
    ]);
    expect(result[1]!.shared).toBe(true);
    expect(result[0]!.shared).toBe(false);
  });
});

describe('tripPickerLabel in other languages', () => {
  it('writes the day in the language asked for', () => {
    const trip = { id: 't', label: 'A → B', departsAt: '2026-10-29T10:30:00.000Z' } as never;
    expect(tripPickerLabel(trip, 'en')).toMatch(/^A → B · .*Thu/);
    expect(tripPickerLabel(trip)).toMatch(/^A → B · .*jue/);
  });
});
