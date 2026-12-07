import { describe, expect, it } from 'vitest';
import { isCalendarDate, isValidDayRange } from './network.js';

describe('isCalendarDate', () => {
  it('accepts real days and rejects impossible ones', () => {
    expect(isCalendarDate('2026-12-06')).toBe(true);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-45')).toBe(false);
    expect(isCalendarDate('2026-1-5')).toBe(false);
    expect(isCalendarDate(undefined)).toBe(false);
  });
});

describe('isValidDayRange', () => {
  it('needs ordered real days within the limit', () => {
    expect(isValidDayRange('2026-01-01', '2026-01-31', 366)).toBe(true);
    expect(isValidDayRange('2026-01-31', '2026-01-01', 366)).toBe(false);
    expect(isValidDayRange('2026-01-01', '2026-02-30', 366)).toBe(false);
    expect(isValidDayRange('2025-01-01', '2025-12-31', 365)).toBe(true);
    expect(isValidDayRange('2025-01-01', '2026-01-01', 365)).toBe(false);
  });
});
