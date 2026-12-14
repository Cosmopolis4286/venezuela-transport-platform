/** `YYYY-MM-DD` that is a real calendar date. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** A real date within a believable window: a birth date (1900 to today) or an expiry (2000-2100). */
export function isDateBetween(value: string, min: string, max: string): boolean {
  return isIsoDate(value) && value >= min && value <= max;
}

/** Today as `YYYY-MM-DD` in Venezuela (UTC-4), for "not in the future" checks. */
export function todayIso(now: Date = new Date()): string {
  return new Date(now.getTime() - 4 * 3_600_000).toISOString().slice(0, 10);
}
