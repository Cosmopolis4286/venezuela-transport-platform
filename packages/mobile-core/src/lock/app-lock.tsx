import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Body, Button, Card, Heading, Screen, Subheading } from '../ui/components';
import { shouldLock, type BiometricKind } from './lock-rules';
import {
  askUnlock,
  biometricKind,
  isIos,
  phoneIsSecured,
  readLockEnabled,
  writeLockEnabled,
  type LockSetting,
} from './lock-store';

/** Names the way to unlock ("Face ID", "tu huella"…), for the lock screen and the settings card. */
function useUnlockWord(kind: BiometricKind): string {
  const t = useI18n().core.appLock;
  if (kind === 'face') return isIos ? t.faceId : t.face;
  return t[kind === 'fingerprint' ? 'fingerprint' : kind === 'iris' ? 'iris' : 'anyBiometric'];
}

function useBiometricKind(): BiometricKind {
  const [kind, setKind] = useState<BiometricKind>('any');
  useEffect(() => {
    let active = true;
    void biometricKind().then((value) => {
      if (active) setKind(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return kind;
}

/**
 * Covers the app with a lock screen when it opens and after a minute in the background, while the
 * person is signed in. It asks for the fingerprint, face or the phone's PIN. The session and the
 * data saved on the phone stay as they are; this only keeps someone who picks up the phone out.
 * The lock screen also offers to sign out, for whoever cannot unlock (a new phone, a broken sensor).
 */
export function AppLockGate({
  setting,
  appName,
  onUnlocked,
  children,
}: {
  setting: LockSetting;
  /** Shown in the system prompt: "Desbloquea VTP". */
  appName: string;
  /** Called when the person proved who they are (the drivers' app remembers it for money screens). */
  onUnlocked?: () => void;
  children: ReactNode;
}) {
  const { state, signOut } = useAuth();
  const t = useI18n().core.appLock;
  const kind = useBiometricKind();
  const word = useUnlockWord(kind);
  const signedIn = state.status === 'signedIn';
  const userId = state.status === 'signedIn' ? state.user.id : null;
  // Locked for one account: signing out and in as someone else never shows a stale lock.
  const [lockedFor, setLockedFor] = useState<string | null>(null);
  const locked = userId !== null && lockedFor === userId;
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const leftAt = useRef<number | null>(null);
  const first = useRef(true);

  const unlock = useCallback(async () => {
    setChecking(true);
    setFailed(false);
    const ok = await askUnlock(t.prompt(appName), t.cancel);
    if (ok) {
      onUnlocked?.();
      setLockedFor(null);
    } else {
      setFailed(true);
    }
    setChecking(false);
  }, [appName, onUnlocked, t]);

  const evaluate = useCallback(
    async (coldStart: boolean) => {
      const [enabled, secured] = await Promise.all([readLockEnabled(setting), phoneIsSecured()]);
      if (shouldLock({ enabled, secured, coldStart, leftAt: leftAt.current, now: Date.now() })) {
        setLockedFor(userId);
        void unlock();
      }
    },
    [setting, unlock, userId],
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
      <Screen safeTop>
        <Heading>{t.lockedTitle}</Heading>
        <Body muted>{t.lockedBody(word)}</Body>
        {failed ? <Banner tone="warning">{t.failed}</Banner> : null}
        <Button title={t.unlock(word)} loading={checking} onPress={() => void unlock()} />
        <Button variant="link" title={t.signOut} onPress={() => void signOut()} />
      </Screen>
    );
  }
  return <>{children}</>;
}

/**
 * Card to turn the lock on or off. Both directions ask for the fingerprint, face or PIN first: it
 * proves the unlock works before the person relies on it, and keeps others from turning it off.
 */
export function AppLockToggle({ setting, appName }: { setting: LockSetting; appName: string }) {
  const t = useI18n().core.appLock;
  const kind = useBiometricKind();
  const word = useUnlockWord(kind);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secured, setSecured] = useState(true);

  useEffect(() => {
    void readLockEnabled(setting).then(setEnabled);
    void phoneIsSecured().then(setSecured);
  }, [setting]);

  if (enabled === null) return null;
  const change = async () => {
    if (!(await askUnlock(t.confirm, t.cancel))) return;
    await writeLockEnabled(setting, !enabled);
    setEnabled(!enabled);
  };

  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      <Body>{enabled ? t.on(word) : t.off}</Body>
      {!secured ? <Body muted>{t.noScreenLock}</Body> : null}
      <Button
        variant="secondary"
        title={enabled ? t.disable : t.enable(word)}
        disabled={!secured && !enabled}
        onPress={() => void change()}
      />
      <Body muted>{t.note(appName)}</Body>
    </Card>
  );
}
