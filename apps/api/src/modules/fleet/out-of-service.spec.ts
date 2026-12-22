import { describe, expect, it } from 'vitest';
import { downtimeBetween, monthBounds, toDays } from './out-of-service.js';

const day = 86_400_000;
const at = (iso: string) => new Date(`${iso}T04:00:00Z`);

describe('downtimeBetween', () => {
  const { start, end } = monthBounds('2026-03');

  it('counts nothing for a vehicle that never stopped', () => {
    expect(downtimeBetween([], start, end)).toEqual({ breakdownMs: 0, maintenanceMs: 0, stops: 0 });
  });

  it('counts the days between a breakdown and the repair', () => {
    const result = downtimeBetween(
      [
        { availability: 'breakdown', at: at('2026-03-05') },
        { availability: 'available', at: at('2026-03-08') },
      ],
      start,
      end,
    );
    expect(result).toEqual({ breakdownMs: 3 * day, maintenanceMs: 0, stops: 1 });
  });

  it('carries a state that began before the month and is still open', () => {
    const result = downtimeBetween(
      [{ availability: 'maintenance', at: at('2026-02-20') }],
      start,
      end,
    );
    expect(result).toEqual({ breakdownMs: 0, maintenanceMs: 31 * day, stops: 0 });
  });

  it('splits breakdown and maintenance and counts one stop for a change between them', () => {
    const result = downtimeBetween(
      [
        { availability: 'breakdown', at: at('2026-03-10') },
        { availability: 'maintenance', at: at('2026-03-12') },
        { availability: 'available', at: at('2026-03-15') },
      ],
      start,
      end,
    );
    expect(result).toEqual({ breakdownMs: 2 * day, maintenanceMs: 3 * day, stops: 1 });
  });

  it('stops counting at the end of the window', () => {
    const now = at('2026-03-04');
    const result = downtimeBetween(
      [{ availability: 'breakdown', at: at('2026-03-02') }],
      start,
      now,
    );
    expect(result.breakdownMs).toBe(2 * day);
  });
});

describe('toDays', () => {
  it('rounds to one decimal', () => {
    expect(toDays(36 * 3_600_000)).toBe(1.5);
    expect(toDays(0)).toBe(0);
  });
});
