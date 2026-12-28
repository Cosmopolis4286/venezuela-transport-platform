'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { detectContact } from '@/lib/login-hints';
import { cn } from '@/lib/utils';
import { signInWithCode, type CodeState } from '../actions';
import { CodeBoxes } from './code-boxes';
import { useRemembered, useSecondsUntil } from './use-remembered';

const CHANNEL_KEY = 'vtp.login.channel';

export function CodeForm({ next }: { next: string }) {
  // Remounting the form is how "use another number" starts over.
  const [attempt, setAttempt] = useState(0);
  return <CodeSteps key={attempt} next={next} onRestart={() => setAttempt((n) => n + 1)} />;
}

function CodeSteps({ next, onRestart }: { next: string; onRestart: () => void }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(
    signInWithCode,
    initialFormState,
  );
  const challenge = state.challenge;
  const formRef = useRef<HTMLFormElement>(null);
  // Controlled, so what was typed survives the form reset after a server answer.
  const [phoneChannel, setPhoneChannel] = useRemembered(
    CHANNEL_KEY,
    ['sms', 'whatsapp'] as const,
    'sms',
  );
  const [destination, setDestination] = useState('');
  // One box for both: an «@» means e-mail, otherwise it is a phone and SMS or WhatsApp is offered.
  const kind = detectContact(destination);
  const isEmail = kind === 'email';
  const channel = isEmail ? 'email' : phoneChannel;
  const [complete, setComplete] = useState(false);
  const resendIn = useSecondsUntil(challenge?.resendAvailableAt);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="channel" value={channel} />
      <input type="hidden" name="destination" value={destination} />
      {challenge ? (
        <>
          <input type="hidden" name="challengeId" value={challenge.challengeId} />
          <Alert variant="success">Enviamos un código a {challenge.destinationHint}.</Alert>
          {/* A new challenge (first code or a resend) remounts it with an empty box. */}
          <div key={challenge.challengeId} className="flex flex-col gap-2">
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
        </>
      ) : (
        <>
          <Field
            label="Correo o teléfono"
            htmlFor="destination-input"
            hint={
              kind === 'email'
                ? 'Te enviamos el código por correo.'
                : 'Ejemplo: 0412-1234567 o tu correo'
            }
          >
            <Input
              id="destination-input"
              maxLength={254}
              minLength={3}
              type="text"
              inputMode={isEmail ? 'email' : 'text'}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              aria-invalid={Boolean(state.error) || undefined}
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          </Field>
          {kind === 'phone' ? (
            <div
              role="radiogroup"
              aria-label="Recibir el código por"
              className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm motion-safe:animate-fade-in"
            >
              {(['sms', 'whatsapp'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={phoneChannel === value}
                  onClick={() => setPhoneChannel(value)}
                  className={cn(
                    'rounded-md px-3 py-1.5 transition-colors',
                    phoneChannel === value
                      ? 'bg-background font-medium shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {value === 'sms' ? 'SMS' : 'WhatsApp'}
                </button>
              ))}
            </div>
          ) : null}
        </>
      )}
      {state.error ? (
        <Alert variant="destructive" className="motion-safe:animate-shake">
          {state.error}
        </Alert>
      ) : null}
      <Button type="submit" disabled={pending || (!!challenge && !complete)}>
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {challenge ? 'Verificando…' : 'Enviando…'}
          </>
        ) : challenge ? (
          'Verificar y entrar'
        ) : (
          'Enviar código'
        )}
      </Button>
      {challenge ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          <button
            type="submit"
            name="resend"
            value="1"
            formNoValidate
            disabled={pending || resendIn > 0}
            className="font-medium whitespace-nowrap underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          >
            {resendIn > 0 ? `Reenviar código (${resendIn} s)` : 'Reenviar código'}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="text-muted-foreground underline-offset-4 hover:underline"
          >
            Usar otro número o correo
          </button>
        </div>
      ) : null}
      {challenge ? (
        <p className="text-center text-xs text-muted-foreground">
          Al continuar aceptas los{' '}
          <Link href="/es/legal/terminos" target="_blank" className="underline underline-offset-4">
            Términos y Condiciones
          </Link>{' '}
          y la{' '}
          <Link
            href="/es/legal/privacidad"
            target="_blank"
            className="underline underline-offset-4"
          >
            Política de Privacidad
          </Link>
          .
        </p>
      ) : null}
    </form>
  );
}
