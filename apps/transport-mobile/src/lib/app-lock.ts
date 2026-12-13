/** How long the app may stay in the background before it asks for the fingerprint or PIN again. */
export const LOCK_GRACE_MS = 60_000;

/**
 * Whether the app must lock. `leftAt` is when it went to the background (null while it is open).
 * A cold start has no `leftAt` memory: the caller passes `coldStart`.
 */
export function shouldLock(input: {
  enabled: boolean;
  secured: boolean;
  coldStart: boolean;
  leftAt: number | null;
  now: number;
}): boolean {
  // Without a screen lock on the phone there is nothing to ask for: never lock the driver out.
  if (!input.enabled || !input.secured) return false;
  if (input.coldStart) return true;
  return input.leftAt !== null && input.now - input.leftAt >= LOCK_GRACE_MS;
}

/** How long a fingerprint or PIN stays valid for the screens with money (cobros). */
export const RECENT_UNLOCK_MS = 5 * 60_000;

/** True when the last unlock is recent enough to open a money screen without asking again. */
export function unlockIsRecent(lastUnlockAt: number | null, now: number): boolean {
  return lastUnlockAt !== null && now - lastUnlockAt < RECENT_UNLOCK_MS;
}
