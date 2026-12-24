import type { TripClosure } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  addAmounts,
  balancedShare,
  closingDrivers,
  discrepancyTotal,
  sinceDate,
  sortClosures,
  unboardedTotal,
} from './closures';

const closure = (over: Partial<TripClosure>): TripClosure =>
  ({
    id: 'c',
    serviceDate: '2026-12-20',
    closedAt: '2026-12-20T20:00:00Z',
    closedBy: 'Ana Pérez',
    status: 'balanced',
    discrepancies: [],
    ...over,
  }) as TripClosure;

const short = (amount: string, currency: 'USD' | 'VES' = 'USD') => ({
  kind: 'cash_short' as const,
  currency,
  amount,
  count: null,
});

describe('addAmounts', () => {
  it('adds per currency without floating point drift', () => {
    expect(
      addAmounts([
        { currency: 'VES', amount: '100.10' },
        { currency: 'USD', amount: '0.10' },
        { currency: 'USD', amount: '0.20' },
      ]),
    ).toEqual([
      { currency: 'USD', amount: '0.30' },
      { currency: 'VES', amount: '100.10' },
    ]);
    expect(addAmounts([])).toEqual([]);
  });
});

describe('discrepancies', () => {
  const list = [
    closure({ id: '1', status: 'review', discrepancies: [short('5.00'), short('250.00', 'VES')] }),
    closure({ id: '2', status: 'review', discrepancies: [short('2.50')] }),
    closure({
      id: '3',
      status: 'review',
      discrepancies: [
        { kind: 'cash_over', currency: 'USD', amount: '1.00', count: null },
        { kind: 'unboarded_cash_bookings', currency: null, amount: null, count: 3 },
      ],
    }),
  ];
  it('totals the money that is short or over', () => {
    expect(discrepancyTotal(list, 'cash_short')).toEqual([
      { currency: 'USD', amount: '7.50' },
      { currency: 'VES', amount: '250.00' },
    ]);
    expect(discrepancyTotal(list, 'cash_over')).toEqual([{ currency: 'USD', amount: '1.00' }]);
  });
  it('counts bookings paid on board that never boarded', () => {
    expect(unboardedTotal(list)).toBe(3);
  });
});

describe('lists', () => {
  const a = closure({ id: 'a', serviceDate: '2026-12-01', closedBy: 'Zoe' });
  const b = closure({ id: 'b', serviceDate: '2026-12-20', status: 'review' });
  it('keeps the trips of the period', () => {
    expect(sinceDate([a, b], '2026-12-10').map((c) => c.id)).toEqual(['b']);
  });
  it('sorts oldest first for review and newest first otherwise', () => {
    expect(sortClosures([b, a], true).map((c) => c.id)).toEqual(['a', 'b']);
    expect(sortClosures([a, b], false).map((c) => c.id)).toEqual(['b', 'a']);
  });
  it('shares balanced closures', () => {
    expect(balancedShare([a, b])).toBe(50);
    expect(balancedShare([])).toBeNull();
  });
  it('lists the drivers once, sorted', () => {
    expect(closingDrivers([a, b, closure({ closedBy: null })])).toEqual(['Ana Pérez', 'Zoe']);
  });
});
