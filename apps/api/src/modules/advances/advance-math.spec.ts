import { describe, expect, it } from 'vitest';
import { outstandingOf, weeklyDeduction } from './advance-math.js';

describe('weeklyDeduction', () => {
  it('keeps the share of the payout, rounded down to cents', () => {
    expect(weeklyDeduction('40.00', '100.00', 50)).toBe('20.00');
    expect(weeklyDeduction('10.01', '100.00', 50)).toBe('5.00');
    expect(weeklyDeduction('33.33', '100.00', 30)).toBe('9.99');
  });

  it('never keeps more than what is owed', () => {
    expect(weeklyDeduction('200.00', '15.50', 100)).toBe('15.50');
    expect(weeklyDeduction('40.00', '0.00', 50)).toBe('0.00');
  });

  it('keeps nothing at 0 percent', () => {
    expect(weeklyDeduction('40.00', '100.00', 0)).toBe('0.00');
  });
});

describe('outstandingOf', () => {
  it('is what is left, never negative', () => {
    expect(outstandingOf('100.00', '35.25')).toBe('64.75');
    expect(outstandingOf('100.00', '100.00')).toBe('0.00');
    expect(outstandingOf('100.00', '120.00')).toBe('0.00');
  });
});
