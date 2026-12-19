import { describe, expect, it } from 'vitest';
import {
  bucketFor,
  bucketLabel,
  daysInRange,
  occupancyByBucket,
  periodShortcuts,
  sumByBucket,
} from './report-charts';

describe('report charts', () => {
  it('counts days and picks a readable bucket', () => {
    expect(daysInRange('2026-10-01', '2026-10-30')).toBe(30);
    expect(bucketFor(30)).toBe('day');
    expect(bucketFor(90)).toBe('week');
    expect(bucketFor(366)).toBe('month');
  });

  it('sums by day keeping the quiet days', () => {
    const points = sumByBucket(
      [
        { date: '2026-10-01', value: 5 },
        { date: '2026-10-03', value: 2 },
        { date: '2026-10-03', value: 1 },
      ],
      '2026-10-01',
      '2026-10-03',
      'day',
    );
    expect(points.map((p) => p.value)).toEqual([5, 0, 3]);
    expect(points[0]!.label).toBe('01/10');
  });

  it('groups weeks from Monday and months by name', () => {
    // 2026-10-05 is a Monday; the 4th (Sunday) belongs to the week of the 28th of September.
    const weeks = sumByBucket(
      [
        { date: '2026-10-04', value: 1 },
        { date: '2026-10-05', value: 2 },
        { date: '2026-10-11', value: 3 },
      ],
      '2026-10-04',
      '2026-10-11',
      'week',
    );
    expect(weeks.map((p) => [p.key, p.value])).toEqual([
      ['2026-09-28', 1],
      ['2026-10-05', 5],
    ]);
    expect(bucketLabel('2026-10', 'month')).toBe('oct 2026');
    const months = sumByBucket(
      [{ date: '2026-11-02', value: 4 }],
      '2026-10-15',
      '2026-11-20',
      'month',
    );
    expect(months.map((p) => [p.label, p.value])).toEqual([
      ['oct 2026', 0],
      ['nov 2026', 4],
    ]);
  });

  it('computes occupancy as sold over offered seats', () => {
    const points = occupancyByBucket(
      [
        { serviceDate: '2026-10-01', capacity: 10, soldSeats: 5 },
        { serviceDate: '2026-10-01', capacity: 10, soldSeats: 10 },
      ],
      '2026-10-01',
      '2026-10-02',
      'day',
    );
    expect(points.map((p) => p.value)).toEqual([75, 0]);
  });

  it('offers quick periods ending today', () => {
    const [week, , , month] = periodShortcuts('2026-10-29');
    expect(week).toMatchObject({ from: '2026-10-23', to: '2026-10-29' });
    expect(month).toMatchObject({ from: '2026-10-01', to: '2026-10-29' });
  });
});
