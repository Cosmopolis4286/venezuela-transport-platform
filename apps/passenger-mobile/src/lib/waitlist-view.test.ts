import { daysSince } from './waitlist-view';

describe('daysSince', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');

  it('counts whole days, and is 0 for today', () => {
    expect(daysSince('2026-12-24T01:00:00Z', now)).toBe(0);
    expect(daysSince('2026-12-23T11:00:00Z', now)).toBe(1);
    expect(daysSince('2026-12-19T12:00:00Z', now)).toBe(5);
  });

  it('never goes below zero when the clock is behind', () => {
    expect(daysSince('2026-12-25T12:00:00Z', now)).toBe(0);
  });
});
