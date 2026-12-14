import { isDateBetween, isIsoDate, todayIso } from './validation';

describe('isIsoDate', () => {
  it('accepts real calendar dates only', () => {
    expect(isIsoDate('1990-04-21')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2023-02-29')).toBe(false);
    expect(isIsoDate('21/04/1990')).toBe(false);
    expect(isIsoDate('1990-4-21')).toBe(false);
  });
});

describe('isDateBetween', () => {
  it('rejects real dates outside the window', () => {
    expect(isDateBetween('1990-04-21', '1900-01-01', '2026-12-14')).toBe(true);
    expect(isDateBetween('1850-01-01', '1900-01-01', '2026-12-14')).toBe(false);
    expect(isDateBetween('2030-01-01', '1900-01-01', '2026-12-14')).toBe(false);
    expect(isDateBetween('2023-02-29', '1900-01-01', '2026-12-14')).toBe(false);
  });
  it('gives today in Venezuela', () => {
    expect(todayIso(new Date('2026-12-14T02:00:00Z'))).toBe('2026-12-13');
  });
});
