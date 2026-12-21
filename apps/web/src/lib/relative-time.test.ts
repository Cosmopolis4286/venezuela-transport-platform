import { describe, expect, it } from 'vitest';
import { departsIn } from './relative-time';

describe('departsIn', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  it('speaks in minutes, hours and days', () => {
    expect(departsIn('2026-12-20T12:25:00Z', now)).toBe('en 25 min');
    expect(departsIn('2026-12-20T15:00:00Z', now)).toBe('en 3 h');
    expect(departsIn('2026-12-21T12:00:00Z', now)).toBe('mañana');
    expect(departsIn('2026-12-24T12:00:00Z', now)).toBe('en 4 días');
    expect(departsIn('2026-12-20T11:00:00Z', now)).toBe('ya salió');
  });
});
