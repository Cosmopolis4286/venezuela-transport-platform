'use client';

import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';
import type { PasskeysResponse } from '@vtp/shared-types';
import { Fingerprint, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { passkeyRegistrationOptions, removePasskey, savePasskey } from '../actions';

const noop = () => () => {};
const date = (iso: string) =>
  new Date(iso).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });

/** Passkeys of the account: enter with a fingerprint, face or PIN, no password (ADR-356). */
export function PasskeysCard({ data }: { data: PasskeysResponse }) {
  const supported = useSyncExternalStore(noop, browserSupportsWebAuthn, () => true);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setPending(true);
    setError(null);
    try {
      const start = await passkeyRegistrationOptions();
      if (!start.ok) {
        setError(start.error);
        return;
      }
      const response = await startRegistration({
        optionsJSON: start.options as unknown as Parameters<
          typeof startRegistration
        >[0]['optionsJSON'],
      });
      const saved = await savePasskey(
        start.challengeId,
        response as unknown as Record<string, unknown>,
        // The name the person will recognise it by: this browser and system.
        navigator.userAgent.includes('Mobile') ? 'Mi teléfono' : 'Este equipo',
      );
      if (saved.error) setError(saved.error);
      else router.refresh();
    } catch (caught) {
      if ((caught as Error).name === 'InvalidStateError') {
        setError('Este dispositivo ya tiene una llave de acceso de tu cuenta.');
      } else if ((caught as Error).name !== 'NotAllowedError') {
        setError('No pudimos crear la llave de acceso en este dispositivo.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card id="llaves" className="scroll-mt-20">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Llaves de acceso</CardTitle>
          <CardDescription>
            Entra con tu huella, tu cara o el PIN de tu teléfono o computador, sin contraseña ni
            códigos. Tu dispositivo guarda la llave; nosotros solo guardamos su parte pública.
            Entrar con una llave cuenta además como verificación en dos pasos.
          </CardDescription>
        </div>
        {data.passkeys.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {data.passkeys.map((passkey) => (
              <li key={passkey.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
                <Fingerprint className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium">{passkey.name}</span>
                  <span className="text-xs text-muted-foreground">
                    Agregada el {date(passkey.createdAt)}
                    {passkey.lastUsedAt ? ` · Usada el ${date(passkey.lastUsedAt)}` : ' · Sin usar'}
                  </span>
                </div>
                <ActionForm action={removePasskey} hidden={{ id: passkey.id }}>
                  <SubmitButton
                    variant="ghost"
                    size="sm"
                    confirm="Ya no podrás entrar con esta llave de acceso."
                    confirmTitle="¿Quitar la llave de acceso?"
                    confirmLabel="Quitar"
                  >
                    Quitar
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
        {!data.available ? (
          <Alert>Todavía no está disponible en este servidor.</Alert>
        ) : !supported ? (
          <Alert>Este navegador no admite llaves de acceso.</Alert>
        ) : (
          <div className="flex flex-col gap-2">
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={add}
              disabled={pending}
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Fingerprint className="h-4 w-4" aria-hidden />
              )}
              Agregar una llave en este dispositivo
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
