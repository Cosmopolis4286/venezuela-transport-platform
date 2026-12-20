import { AppLockToggle as SharedAppLockToggle } from '@vtp/mobile-core';
import { APP_LOCK_SETTING } from '@/lib/app-lock-store';

/** Turns the lock on or off; both directions ask for the fingerprint, face or PIN first. */
export function AppLockToggle() {
  return <SharedAppLockToggle setting={APP_LOCK_SETTING} appName="VTP Transportistas" />;
}
