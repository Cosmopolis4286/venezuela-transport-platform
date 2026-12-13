import { Body, Button, Card, Subheading } from '@vtp/mobile-core';
import { useEffect, useState } from 'react';
import { askUnlock, phoneIsSecured, readLockEnabled, writeLockEnabled } from '@/lib/app-lock-store';

/** Turns the lock on or off. Turning it off asks for the fingerprint or PIN first. */
export function AppLockToggle() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secured, setSecured] = useState(true);

  useEffect(() => {
    void readLockEnabled().then(setEnabled);
    void phoneIsSecured().then(setSecured);
  }, []);

  if (enabled === null) return null;
  const change = async () => {
    if (enabled && !(await askUnlock('Confirma que eres tú'))) return;
    await writeLockEnabled(!enabled);
    setEnabled(!enabled);
  };

  return (
    <Card>
      <Subheading>Seguridad</Subheading>
      <Body>
        {enabled
          ? 'La app pide tu huella, tu cara o el PIN del teléfono al abrirla.'
          : 'La app abre sin pedir huella ni PIN.'}
      </Body>
      {!secured ? (
        <Body muted>Tu teléfono no tiene bloqueo de pantalla: ponle uno para que funcione.</Body>
      ) : null}
      <Button
        variant="secondary"
        title={enabled ? 'Dejar de pedir huella al abrir' : 'Pedir huella al abrir'}
        onPress={() => void change()}
      />
    </Card>
  );
}
