const DAY_MS = 86_400_000;

/** Whole days since an instant, never negative: "today" is 0. */
export function daysSince(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY_MS));
}
