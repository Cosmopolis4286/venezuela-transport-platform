import { describe, expect, it } from 'vitest';
import { periodBounds, progressOf } from './goal-progress.js';

describe('periodBounds', () => {
  it('gives the month and the quarter that hold the day', () => {
    expect(periodBounds('month', '2026-12-26')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodBounds('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodBounds('quarter', '2026-11-05')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(periodBounds('quarter', '2026-03-31')).toEqual({ from: '2026-01-01', to: '2026-03-31' });
  });
});

describe('progressOf', () => {
  const base = { metric: 'paid_bookings', from: '2026-12-01', to: '2026-12-31' } as const;

  it('projects the pace of a cumulative figure to the end of the period', () => {
    const p = progressOf({ ...base, current: 50, target: 100, today: '2026-12-15' });
    expect(p).toMatchObject({
      percent: 50,
      elapsedPercent: 48,
      projected: '103.33',
      state: 'on_track',
    });
    expect(progressOf({ ...base, current: 30, target: 100, today: '2026-12-15' }).state).toBe(
      'behind',
    );
  });

  it('says reached once the target is passed, and waits a few days before calling it behind', () => {
    expect(progressOf({ ...base, current: 100, target: 100, today: '2026-12-05' }).state).toBe(
      'reached',
    );
    expect(progressOf({ ...base, current: 0, target: 100, today: '2026-12-02' }).state).toBe(
      'on_track',
    );
    expect(progressOf({ ...base, current: 0, target: 100, today: '2026-12-04' }).state).toBe(
      'behind',
    );
  });

  it('does not project a picture of today', () => {
    const p = progressOf({
      ...base,
      metric: 'active_organizations',
      current: 8,
      target: 10,
      today: '2026-12-26',
    });
    expect(p).toMatchObject({ projected: '8', state: 'behind' });
  });
});
