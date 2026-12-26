import { describe, expect, it } from 'vitest';
import { looksLikeSameExpense } from './expense-match.js';

const fuel = { kind: 'fuel', currency: 'USD', amount: '40.00', spentOn: '2026-12-10' } as const;

describe('looksLikeSameExpense', () => {
  it('matches the same kind, near date and near amount', () => {
    expect(looksLikeSameExpense(fuel, { ...fuel, amount: '42.00', spentOn: '2026-12-12' })).toBe(
      true,
    );
    expect(looksLikeSameExpense(fuel, fuel)).toBe(true);
  });

  it('does not match another kind or currency', () => {
    expect(looksLikeSameExpense(fuel, { ...fuel, kind: 'toll' })).toBe(false);
    expect(looksLikeSameExpense(fuel, { ...fuel, currency: 'VES' })).toBe(false);
  });

  it('does not match a date farther than the window (either direction)', () => {
    expect(looksLikeSameExpense(fuel, { ...fuel, spentOn: '2026-12-14' })).toBe(false);
    expect(looksLikeSameExpense(fuel, { ...fuel, spentOn: '2026-12-06' })).toBe(false);
    expect(looksLikeSameExpense(fuel, { ...fuel, spentOn: '2026-12-13' })).toBe(true);
  });

  it('does not match amounts more than 10% apart', () => {
    expect(looksLikeSameExpense(fuel, { ...fuel, amount: '50.00' })).toBe(false);
    expect(looksLikeSameExpense(fuel, { ...fuel, amount: '36.00' })).toBe(true);
    expect(looksLikeSameExpense(fuel, { ...fuel, amount: '35.00' })).toBe(false);
  });

  it('is symmetric', () => {
    const other = { ...fuel, amount: '44.00', spentOn: '2026-12-13' };
    expect(looksLikeSameExpense(fuel, other)).toBe(looksLikeSameExpense(other, fuel));
  });
});
