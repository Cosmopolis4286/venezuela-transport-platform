import { AppLockGate as SharedAppLockGate } from '@vtp/mobile-core';
import type { ReactNode } from 'react';
import { APP_LOCK_SETTING } from '@/lib/app-lock-store';
import { markUnlocked } from '@/lib/sensitive-access';

/** The shared lock (`@vtp/mobile-core`), on by default for drivers; remembers the unlock for money screens. */
export function AppLockGate({ children }: { children: ReactNode }) {
  return (
    <SharedAppLockGate
      setting={APP_LOCK_SETTING}
      appName="VTP Transportistas"
      onUnlocked={markUnlocked}
    >
      {children}
    </SharedAppLockGate>
  );
}
