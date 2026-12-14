import { Body, Button, Card, Subheading } from '@vtp/mobile-core';
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/use-t';
import {
  askUnlock,
  phoneIsSecured,
  readTicketLock,
  writeTicketLock,
} from '@/lib/ticket-lock-store';

/** Optional lock for the tickets (QR and PIN). Turning it on or off asks for the fingerprint or PIN. */
export function TicketLockToggle() {
  const { t } = useT();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secured, setSecured] = useState(true);

  useEffect(() => {
    void readTicketLock().then(setEnabled);
    void phoneIsSecured().then(setSecured);
  }, []);

  if (enabled === null) return null;
  const change = async () => {
    // Proving it works before turning it on avoids locking the person out of their own ticket.
    if (!(await askUnlock(t.ticketLock.confirm, t.ticketLock.cancel))) return;
    await writeTicketLock(!enabled);
    setEnabled(!enabled);
  };

  return (
    <Card>
      <Subheading>{t.ticketLock.title}</Subheading>
      <Body>{enabled ? t.ticketLock.on : t.ticketLock.off}</Body>
      {!secured && !enabled ? <Body muted>{t.ticketLock.noScreenLock}</Body> : null}
      <Body muted>{t.ticketLock.pinNotice}</Body>
      <Button
        variant="secondary"
        title={enabled ? t.ticketLock.disable : t.ticketLock.enable}
        disabled={!secured && !enabled}
        onPress={() => void change()}
      />
    </Card>
  );
}
