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
