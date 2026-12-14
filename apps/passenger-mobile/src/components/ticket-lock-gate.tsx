import { Body, Button } from '@vtp/mobile-core';
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/use-t';
import { askUnlock, readTicketLock } from '@/lib/ticket-lock-store';

/**
 * Hides a ticket's QR and PIN behind the fingerprint, face or phone PIN when the passenger turned
 * the lock on in "Mi cuenta". Off by default. It works without signal: the phone checks the person.
 * Once shown, the ticket stays visible until the screen is left, so it is quick at the door.
 */
export function TicketLockGate({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [locked, setLocked] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void readTicketLock().then(setLocked);
  }, []);

  if (locked === null) return null;
  if (!locked) return <>{children}</>;
  const unlock = async () => {
    setFailed(false);
    if (await askUnlock(t.ticketLock.prompt, t.ticketLock.cancel)) setLocked(false);
    else setFailed(true);
  };
  return (
    <>
      <Body muted>{t.ticketLock.hidden}</Body>
      {failed ? <Body muted>{t.ticketLock.failed}</Body> : null}
      <Button title={t.ticketLock.show} onPress={() => void unlock()} />
    </>
  );
}
