/** How long a fingerprint or PIN stays valid for the screens with money (cobros). */
export const RECENT_UNLOCK_MS = 5 * 60_000;

/** True when the last unlock is recent enough to open a money screen without asking again. */
export function unlockIsRecent(lastUnlockAt: number | null, now: number): boolean {
  return lastUnlockAt !== null && now - lastUnlockAt < RECENT_UNLOCK_MS;
}
