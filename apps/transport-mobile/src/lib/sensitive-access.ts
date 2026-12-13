import { unlockIsRecent } from './app-lock';
import { askUnlock, phoneIsSecured } from './app-lock-store';

let lastUnlockAt: number | null = null;

/** Called when the person proves who they are (the lock screen or a sensitive action). */
export function markUnlocked(): void {
  lastUnlockAt = Date.now();
}

/**
 * Asks for the fingerprint or PIN before something sensitive. `fresh` always asks (irreversible
 * actions); otherwise a recent unlock is enough (money screens). A phone without a screen lock
 * cannot be asked, so it passes: the home screen already tells the person to set one up.
 */
export async function confirmSensitive(
  message: string,
  options: { fresh?: boolean } = {},
): Promise<boolean> {
  if (!(await phoneIsSecured())) return true;
  if (!options.fresh && unlockIsRecent(lastUnlockAt, Date.now())) return true;
  const ok = await askUnlock(message);
  if (ok) markUnlocked();
  return ok;
}
