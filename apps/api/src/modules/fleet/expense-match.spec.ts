import { describe, expect, it } from 'vitest';
import { coverNeedsNote, isIdenticalExpense, looksLikeSameExpense } from './expense-match.js';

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

describe('isIdenticalExpense', () => {
  it('needs the same kind, currency, amount and day', () => {
    expect(isIdenticalExpense(fuel, { ...fuel, amount: '40' })).toBe(true);
    expect(isIdenticalExpense(fuel, { ...fuel, amount: '40.01' })).toBe(false);
    expect(isIdenticalExpense(fuel, { ...fuel, spentOn: '2026-12-11' })).toBe(false);
    expect(isIdenticalExpense(fuel, { ...fuel, kind: 'toll' })).toBe(false);
    expect(isIdenticalExpense(fuel, { ...fuel, currency: 'VES' })).toBe(false);
  });
});

describe('coverNeedsNote', () => {
  it('asks for a reason only when the amount or the kind differ', () => {
    expect(coverNeedsNote(fuel, { ...fuel, amount: '40.00' })).toBe(false);
    expect(coverNeedsNote(fuel, { ...fuel, amount: '42.00' })).toBe(true);
    expect(coverNeedsNote(fuel, { ...fuel, kind: 'toll' })).toBe(true);
  });
});
