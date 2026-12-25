import type { RateHistorySeries } from '@vtp/shared-types';

const DAY_MS = 86_400_000;
const shiftDay = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const pct = (now: number, before: number): number | null =>
  before > 0 ? Math.round(((now - before) / before) * 10_000) / 100 : null;

/**
 * The history of an official rate for the pages (ADR-277). `rows` come newest first; the change
 * of each day is against the previous day that has a rate, and the 7 and 30 day moves compare
 * the latest rate with the latest one at or before that many days earlier (null if the history
 * does not reach back that far). Only the newest `days` days are returned as points.
 */
export function buildRateSeries(
  currency: 'VES' | 'BRL',
  rows: { date: string; unitsPerUsd: string }[],
  days: number,
): RateHistorySeries {
  const latest = rows[0];
  const at = (daysBack: number): number | null => {
    if (!latest) return null;
    const limit = shiftDay(latest.date, -daysBack);
    const found = rows.find((r) => r.date <= limit);
    return found ? Number(found.unitsPerUsd) : null;
  };
  const move = (daysBack: number): number | null => {
    const before = at(daysBack);
    return latest && before !== null ? pct(Number(latest.unitsPerUsd), before) : null;
  };
  return {
    currency,
    points: rows.slice(0, days).map((row, i) => {
      const previous = rows[i + 1];
      return {
        date: row.date,
        unitsPerUsd: row.unitsPerUsd,
        changePct: previous ? pct(Number(row.unitsPerUsd), Number(previous.unitsPerUsd)) : null,
      };
    }),
    changeDayPct: move(1),
    change7Pct: move(7),
    change30Pct: move(30),
  };
}
