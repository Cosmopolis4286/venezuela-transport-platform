/** A hand-written rate older than this is flagged: nobody remembers to update it. */
export const STALE_MANUAL_RATE_DAYS = 30;

/** `usd` dollars at `unitsPerUsd`, rounded to cents, e.g. `convertUsd('10', '36.5')` → `'365.00'`. */
export function convertUsd(usd: number, unitsPerUsd: string): string | null {
  const rate = Number(unitsPerUsd);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return (Math.round(usd * rate * 100) / 100).toFixed(2);
}

/** Whole days between an ISO instant and `now` (ms); never negative. */
export function daysSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
}

export const isStaleManualRate = (updatedAt: string, now: number) =>
  daysSince(updatedAt, now) >= STALE_MANUAL_RATE_DAYS;

/** The reais-per-dollar rate PIX will use: the official one while there is one, else the manual. */
export function effectiveBrl(
  official: string | null | undefined,
  manual: string | null | undefined,
): { unitsPerUsd: string; source: 'official' | 'manual' } | null {
  if (official) return { unitsPerUsd: official, source: 'official' };
  if (manual) return { unitsPerUsd: manual, source: 'manual' };
  return null;
}
