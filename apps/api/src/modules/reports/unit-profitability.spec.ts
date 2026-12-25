import { describe, expect, it } from 'vitest';
import { mergeAmounts, unitResult } from './unit-profitability.js';

const usd = (amount: string) => ({ currency: 'USD' as const, amount });
const ves = (amount: string) => ({ currency: 'VES' as const, amount });

describe('mergeAmounts', () => {
  it('adds per currency and sorts by currency', () => {
    expect(mergeAmounts([ves('10.00'), usd('5.50')], [usd('4.50')], [])).toEqual([
      usd('10.00'),
      ves('10.00'),
    ]);
    expect(mergeAmounts()).toEqual([]);
  });
});

describe('unitResult', () => {
  it('subtracts the company costs and the shared ones from what the unit earned', () => {
    const r = unitResult([usd('500.00')], [usd('120.00')], [usd('30.00')]);
    expect(r.net).toEqual([usd('350.00')]);
    expect(r.atLoss).toBe(false);
  });

  it('flags a loss', () => {
    const r = unitResult([usd('100.00')], [usd('150.00')], []);
    expect(r.net).toEqual([usd('-50.00')]);
    expect(r.atLoss).toBe(true);
  });

  it('never converts: a cost in another currency than the earnings has no result', () => {
    const r = unitResult([usd('500.00')], [ves('9000.00')], []);
    expect(r.costs).toEqual([ves('9000.00')]);
    expect(r.net).toEqual([]);
    expect(r.atLoss).toBe(false);
  });

  it('with no earnings every cost is a loss; with no costs there is no result', () => {
    const none = unitResult([], [usd('40.00')], []);
    expect(none.net).toEqual([usd('-40.00')]);
    expect(none.atLoss).toBe(true);
    const free = unitResult([usd('80.00')], [], []);
    expect(free.net).toEqual([]);
    expect(free.atLoss).toBe(false);
  });
});
