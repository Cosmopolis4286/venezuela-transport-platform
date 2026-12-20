import type { LockSetting } from '@vtp/mobile-core';

/** Passengers' app: the lock on open is opt-in (the ticket lock is a separate, narrower option). */
export const APP_LOCK_SETTING: LockSetting = { key: 'vtp.appLock.enabled', defaultEnabled: false };
