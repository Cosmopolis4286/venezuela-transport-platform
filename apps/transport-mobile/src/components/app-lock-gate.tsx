import { Body, Button, Heading, Screen, useAuth } from '@vtp/mobile-core';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { shouldLock } from '@/lib/app-lock';
import { askUnlock, phoneIsSecured, readLockEnabled } from '@/lib/app-lock-store';
import { markUnlocked } from '@/lib/sensitive-access';

/**
 * Covers the app with a lock screen when it opens and after a minute in the background, while the
 * driver is signed in. It asks for the fingerprint, face or the phone's PIN. The session and the
 * data saved on the phone stay as they are; this only keeps someone who picks up the phone out.
 */
export function AppLockGate({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const signedIn = state.status === 'signedIn';
  const userId = state.status === 'signedIn' ? state.user.id : null;
  // Locked for one account: signing out and in as someone else never shows a stale lock.
  const [lockedFor, setLockedFor] = useState<string | null>(null);
  const locked = userId !== null && lockedFor === userId;
  const [checking, setChecking] = useState(false);
  const leftAt = useRef<number | null>(null);
  const first = useRef(true);

  const unlock = useCallback(async () => {
    setChecking(true);
    const ok = await askUnlock('Desbloquea VTP Transportistas');
    if (ok) {
      markUnlocked();
      setLockedFor(null);
    }
    setChecking(false);
  }, []);

  const evaluate = useCallback(
    async (coldStart: boolean) => {
      const [enabled, secured] = await Promise.all([readLockEnabled(), phoneIsSecured()]);
      const lock = shouldLock({
        enabled,
        secured,
        coldStart,
        leftAt: leftAt.current,
        now: Date.now(),
      });
      if (lock) {
        setLockedFor(userId);
        void unlock();
      }
    },
    [unlock, userId],
  );

  // A signed-in session found when the app opens asks right away.
  useEffect(() => {
    if (!signedIn) {
      first.current = true;
      return;
    }
    if (first.current) {
      first.current = false;
      void evaluate(true);
    }
  }, [signedIn, evaluate]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') leftAt.current = Date.now();
      else if (next === 'active' && signedIn && leftAt.current !== null) {
        void evaluate(false).finally(() => {
          leftAt.current = null;
        });
      }
    });
    return () => subscription.remove();
  }, [signedIn, evaluate]);

  if (locked) {
    return (
      <Screen>
        <Heading>La app está bloqueada</Heading>
        <Body muted>Usa tu huella, tu cara o el PIN del teléfono para entrar.</Body>
        <Button title="Desbloquear" loading={checking} onPress={() => void unlock()} />
      </Screen>
    );
  }
  return <>{children}</>;
}
