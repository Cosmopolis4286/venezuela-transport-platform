import { describe, expect, it } from 'vitest';
import { monthLabel, monthParam, shiftMonth } from './month';

describe('month', () => {
  it('moves across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-05', 0)).toBe('2026-05');
    expect(shiftMonth('2026-05', -17)).toBe('2024-12');
  });

  it('names the month in Spanish', () => {
    expect(monthLabel('2026-10')).toBe('octubre de 2026');
    expect(monthLabel('2027-01')).toBe('enero de 2027');
  });

  it('only accepts real months from the URL', () => {
    expect(monthParam('2026-10')).toBe('2026-10');
    expect(monthParam('2026-13')).toMatch(/^\d{4}-\d{2}$/);
    expect(monthParam('2026-13')).not.toBe('2026-13');
  });
});
