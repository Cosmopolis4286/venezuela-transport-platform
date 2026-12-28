'use client';

import { Loader2, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useActionState, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState, type FormState } from '@/lib/form-state';
import { signOutFromMfa, verifyMfa } from '../../actions';
import { CodeBoxes } from '../code-boxes';

/** The second step after the password or the code: the 6 digits of the authenticator app. */
export function MfaForm() {
  const next = useSearchParams().get('next') ?? '/portal';
  const [state, action, pending] = useActionState<FormState, FormData>(verifyMfa, initialFormState);
  const [useRecovery, setUseRecovery] = useState(false);
  const [complete, setComplete] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <Card className="motion-safe:animate-slide-up">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <ShieldCheck className="mb-1 h-6 w-6 text-primary" aria-hidden />
          <CardTitle>Verificación en dos pasos</CardTitle>
          <CardDescription>
            {useRecovery
              ? 'Escribe uno de tus códigos de recuperación. Cada uno sirve una sola vez.'
              : 'Abre tu app de autenticación y escribe el código de 6 dígitos de VTP.'}
          </CardDescription>
        </div>
        <form ref={formRef} action={action} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={next} />
          {useRecovery ? (
            <Field label="Código de recuperación" htmlFor="recovery">
              <Input
                id="recovery"
                name="code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={23}
                required
                autoFocus
                aria-invalid={Boolean(state.error) || undefined}
                className="font-mono"
              />
            </Field>
          ) : (
            <div className="flex flex-col gap-2">
              <label htmlFor="code" className="text-sm leading-none font-medium">
                Código de 6 dígitos
              </label>
              <CodeBoxes
                id="code"
                name="code"
                label="Código de 6 dígitos"
                invalid={Boolean(state.error)}
                onChange={setComplete}
                onComplete={() => formRef.current?.requestSubmit()}
                disabled={pending}
              />
            </div>
          )}
          {state.error ? (
            <Alert variant="destructive" className="motion-safe:animate-shake">
              {state.error}
            </Alert>
          ) : null}
          <Button type="submit" disabled={pending || (!useRecovery && !complete)}>
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Verificando…
              </>
            ) : (
              'Verificar y entrar'
            )}
          </Button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          <button
            type="button"
            onClick={() => {
              setUseRecovery((value) => !value);
              setComplete(false);
            }}
            className="font-medium underline-offset-4 hover:underline"
          >
            {useRecovery ? 'Usar la app de autenticación' : 'Usar un código de recuperación'}
          </button>
          <form action={signOutFromMfa}>
            <button
              type="submit"
              className="text-muted-foreground underline-offset-4 hover:underline"
            >
              Cancelar y salir
            </button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
