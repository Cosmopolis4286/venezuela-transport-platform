'use client';

import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import { Fingerprint, Loader2 } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { passkeySignIn, passkeySignInOptions } from '../actions';

const noop = () => () => {};

/** «Entrar con huella o llave de acceso» (ADR-356); hidden where the browser has no passkeys. */
export function PasskeyButton({ next }: { next: string }) {
  // Decided on the client only, so the server and the first render agree (nothing shown).
  const supported = useSyncExternalStore(noop, browserSupportsWebAuthn, () => false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!supported) return null;

  async function signIn() {
    setPending(true);
    setError(null);
    try {
      const start = await passkeySignInOptions();
      if (!start.ok) {
        setError(start.error);
        return;
      }
      const response = await startAuthentication({
        optionsJSON: start.options as unknown as Parameters<
          typeof startAuthentication
        >[0]['optionsJSON'],
      });
      const result = await passkeySignIn(
        start.challengeId,
        response as unknown as Record<string, unknown>,
        next,
      );
      // Only an error comes back; a good sign-in redirects.
      setError(result.error);
    } catch (caught) {
      // Closing the prompt is not an error worth showing.
      if ((caught as Error).name !== 'NotAllowedError') {
        setError('No pudimos usar la llave de acceso. Entra con un código o tu contraseña.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={signIn}
        disabled={pending}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Fingerprint className="h-4 w-4" aria-hidden />
        )}
        Entrar con huella o llave de acceso
      </Button>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
    </div>
  );
}
