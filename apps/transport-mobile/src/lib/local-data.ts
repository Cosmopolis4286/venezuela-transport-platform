import { clearAllOffline, offlinePendingCount } from './offline-store';
import { clearOutbox, outboxPendingCount } from './outbox-store';

/** Work done without signal that is still on this phone and would be lost by signing out. */
export const unsentWork = (): number => outboxPendingCount() + offlinePendingCount();

/**
 * Signing out leaves nothing of the driver on the phone: boarding lists (PINs, passengers' names)
 * and the queue of sales. A phone in Casacoima is often shared or changes hands.
 */
export function clearLocalData(): void {
  clearAllOffline();
  clearOutbox();
}
