import { describe, expect, it } from 'vitest';
import { buildRateSeries } from './rate-history.js';

const rows = [
  { date: '2026-12-25', unitsPerUsd: '110.000000' },
  { date: '2026-12-24', unitsPerUsd: '100.000000' },
  { date: '2026-12-18', unitsPerUsd: '88.000000' },
  { date: '2026-11-20', unitsPerUsd: '50.000000' },
];

describe('buildRateSeries', () => {
  it('works out the change of each day and the 1, 7 and 30 day moves', () => {
    const series = buildRateSeries('VES', rows, 30);
    expect(series.points[0]).toEqual({
      date: '2026-12-25',
      unitsPerUsd: '110.000000',
      changePct: 10,
    });
    expect(series.points[3]!.changePct).toBeNull();
    expect(series.changeDayPct).toBe(10);
    expect(series.change7Pct).toBe(25);
    expect(series.change30Pct).toBe(120);
  });

  it('returns nulls when the history is too short, and trims the points to `days`', () => {
    const short = buildRateSeries('BRL', rows.slice(0, 2), 1);
    expect(short.points).toHaveLength(1);
    expect(short.change7Pct).toBeNull();
    expect(buildRateSeries('BRL', [], 30)).toMatchObject({ points: [], changeDayPct: null });
  });
});
