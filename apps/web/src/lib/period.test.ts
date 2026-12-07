import { describe, expect, it } from 'vitest';
import { cursorFromQuery, periodFromQuery } from './period';

describe('periodFromQuery', () => {
  const today = '2026-12-06';
  it('keeps a valid range', () => {
    expect(periodFromQuery({ from: '2026-11-01', to: '2026-11-30' }, today)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      custom: true,
    });
  });
  it.each([
    [{ from: '2026-13-01', to: '2026-12-01' }],
    [{ from: '2026-12-05', to: '2026-12-01' }],
    [{ from: '2000-01-01', to: '2026-12-01' }],
    [{ from: '2026-12-01' }],
    [{}],
  ])('falls back to the last 30 days for %j', (query) => {
    expect(periodFromQuery(query, today)).toEqual({
      from: '2026-11-07',
      to: '2026-12-06',
      custom: false,
    });
  });
});

describe('cursorFromQuery', () => {
  it('keeps an ISO instant and drops anything else', () => {
    expect(cursorFromQuery('2026-12-06T10:00:00.000Z')).toBe('2026-12-06T10:00:00.000Z');
    expect(cursorFromQuery('ayer')).toBeUndefined();
    expect(cursorFromQuery(undefined)).toBeUndefined();
    expect(cursorFromQuery(['a', 'b'])).toBeUndefined();
  });
});
