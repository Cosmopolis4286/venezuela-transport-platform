import { askUnlock as askUnlockShared, type LockSetting } from '@vtp/mobile-core';

export { phoneIsSecured } from '@vtp/mobile-core';

/** Drivers' app: the lock is on unless the driver turned it off (the key predates the shared lock). */
export const APP_LOCK_SETTING: LockSetting = { key: 'vtp.appLock.enabled', defaultEnabled: true };

/** Asks for the fingerprint, face or the phone's PIN. True when the person proved who they are. */
export function askUnlock(message: string): Promise<boolean> {
  return askUnlockShared(message, 'Cancelar');
}
