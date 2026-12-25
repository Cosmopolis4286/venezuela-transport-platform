import { isValidDayRange, MAX_REPORT_DAYS, todayInVenezuela } from '@vtp/shared-types';

type Query = Record<string, string | string[] | undefined>;

/**
 * `from`/`to` of a report page from its query string. Anything that is not a real, ordered range
 * of at most `MAX_REPORT_DAYS` days (a hand-edited URL, an old bookmark) falls back to the last
 * 30 days instead of sending the API a request it would refuse.
 */
export function periodFromQuery(query: Query, today = todayInVenezuela()) {
  const from = typeof query.from === 'string' ? query.from : undefined;
  const to = typeof query.to === 'string' ? query.to : undefined;
  if (from && to && isValidDayRange(from, to, MAX_REPORT_DAYS)) return { from, to, custom: true };
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: today, custom: false };
}

/** A `before` cursor from the query string (an ISO instant), or undefined when it is not one. */
export function cursorFromQuery(raw: string | string[] | undefined): string | undefined {
  return typeof raw === 'string' && !Number.isNaN(Date.parse(raw)) && raw.length <= 40
    ? raw
    : undefined;
}

const DAY_MS = 86_400_000;
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The range of the same length that ends the day before `from` (both days included). */
export function previousPeriod(from: string, to: string) {
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1), days };
}

/** The range of the same length that starts the day after `to`. */
export function nextPeriod(from: string, to: string) {
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  return { from: addDays(to, 1), to: addDays(to, days), days };
}

/** Change from `previous` to `current` in whole percent; null when there is nothing to compare. */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}
