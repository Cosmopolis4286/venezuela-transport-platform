import type { DepartureOccupancy } from '@vtp/shared-types';

export type Bucket = 'day' | 'week' | 'month';

/** One bar of a report chart: `label` under it, `value` for its height. */
export interface ChartPoint {
  key: string;
  label: string;
  value: number;
}

const DAY_MS = 86_400_000;

/** Whole days between two YYYY-MM-DD, both included. */
export function daysInRange(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

/** Day bars up to 31 days, week bars up to ~6 months, month bars beyond: always readable. */
export function bucketFor(days: number): Bucket {
  return days <= 31 ? 'day' : days <= 190 ? 'week' : 'month';
}

/** The Monday of the week of a YYYY-MM-DD (weeks start on Monday, as in Venezuela). */
function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(+d - back * DAY_MS).toISOString().slice(0, 10);
}

function keyOf(date: string, bucket: Bucket): string {
  return bucket === 'day' ? date : bucket === 'week' ? weekStart(date) : date.slice(0, 7);
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "29/10" for a day or the Monday of a week, "oct 2026" for a month. */
export function bucketLabel(key: string, bucket: Bucket): string {
  if (bucket === 'month') return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  return `${key.slice(8, 10)}/${key.slice(5, 7)}`;
}

/** Sums dated values into day, week or month bars, oldest first (empty buckets are kept). */
export function sumByBucket(
  items: { date: string; value: number }[],
  from: string,
  to: string,
  bucket: Bucket,
): ChartPoint[] {
  const totals = new Map<string, number>();
  // Every bucket of the range, so a quiet week shows as an empty bar instead of vanishing.
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY_MS) {
    totals.set(keyOf(new Date(t).toISOString().slice(0, 10), bucket), 0);
  }
  for (const item of items) {
    const key = keyOf(item.date, bucket);
    totals.set(key, (totals.get(key) ?? 0) + item.value);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ key, label: bucketLabel(key, bucket), value }));
}

/** Seats sold over seats offered per bucket, in whole percent (0 when nothing was offered). */
export function occupancyByBucket(
  departures: Pick<DepartureOccupancy, 'serviceDate' | 'capacity' | 'soldSeats'>[],
  from: string,
  to: string,
  bucket: Bucket,
): ChartPoint[] {
  const sold = sumByBucket(
    departures.map((d) => ({ date: d.serviceDate, value: d.soldSeats })),
    from,
    to,
    bucket,
  );
  const offered = new Map(
    sumByBucket(
      departures.map((d) => ({ date: d.serviceDate, value: d.capacity })),
      from,
      to,
      bucket,
    ).map((p) => [p.key, p.value]),
  );
  return sold.map((p) => {
    const capacity = offered.get(p.key) ?? 0;
    return { ...p, value: capacity > 0 ? Math.round((p.value / capacity) * 100) : 0 };
  });
}

/** Quick periods for the report filter: the last 7, 30 and 90 days and the current month. */
export function periodShortcuts(today: string): { label: string; from: string; to: string }[] {
  const back = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  return [
    { label: '7 días', from: back(7), to: today },
    { label: '30 días', from: back(30), to: today },
    { label: '90 días', from: back(90), to: today },
    { label: 'Este mes', from: `${today.slice(0, 7)}-01`, to: today },
  ];
}
