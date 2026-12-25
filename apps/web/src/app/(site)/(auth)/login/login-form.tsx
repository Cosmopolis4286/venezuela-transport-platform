'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PasswordInput } from '@/components/auth/password-input';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { suggestEmail } from '@/lib/login-hints';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { loginWithPassword, signInWithCode, type CodeState, type PasswordState } from '../actions';

const MODE_KEY = 'vtp.login.mode';
const CHANNEL_KEY = 'vtp.login.channel';

const listeners = new Set<() => void>();

/**
 * A preference kept on this device only (never the e-mail or phone itself). Read with
 * `useSyncExternalStore`, so the server and the first client render agree on `fallback`.
 */
function useRemembered<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const read = (): T => {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value as T) ? (value as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const value = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    read,
    () => fallback,
  );
  const set = (next: T) => {
    try {
      localStorage.setItem(key, next);
    } catch {
      // Private mode: the preference just is not kept.
    }
    listeners.forEach((listener) => listener());
  };
  return [value, set];
}

/** Seconds left until `iso`, ticking every second (0 once reached). */
function useSecondsUntil(iso: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') ?? '/portal';
  const [mode, setMode] = useRemembered(MODE_KEY, ['code', 'password'] as const, 'code');

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Bienvenido de nuevo</CardTitle>
          <CardDescription>Usa un código por teléfono o correo, o tu contraseña.</CardDescription>
        </div>
        {params.get('expired') ? <Alert>Tu sesión expiró. Inicia sesión de nuevo.</Alert> : null}
        {params.get('deleted') ? (
          <Alert variant="success">
            Borramos tu cuenta y tus datos personales. Gracias por usar VTP.
          </Alert>
        ) : null}
        <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
          {(['code', 'password'] as const).map((value) => (
            <button
              key={value}
              role="tab"
              type="button"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                'rounded-md px-3 py-1.5',
                mode === value ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground',
              )}
            >
              {value === 'code' ? 'Con código' : 'Con contraseña'}
            </button>
          ))}
        </div>
        {mode === 'code' ? (
          <CodeForm next={next} />
        ) : (
          <PasswordForm next={next} onUseCode={() => setMode('code')} />
        )}
        <p className="text-center text-sm text-muted-foreground">
          ¿No tienes cuenta?{' '}
          <Link
            href="/register"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Regístrate
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function PasswordForm({ next, onUseCode }: { next: string; onUseCode: () => void }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(
    loginWithPassword,
    initialFormState,
  );
  const [checked, setChecked] = useState(false);
  // Controlled, so the e-mail survives the form reset after a wrong password.
  const [email, setEmail] = useState('');
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Correo" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          autoFocus
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setChecked(false);
          }}
          onBlur={() => setChecked(true)}
        />
        {checked && suggestEmail(email) ? (
          <button
            type="button"
            onClick={() => setEmail(suggestEmail(email) ?? email)}
            className="mt-1 text-left text-xs text-primary underline-offset-4 hover:underline"
          >
            ¿Quisiste decir {suggestEmail(email)}?
          </button>
        ) : null}
      </Field>
      <Field label="Contraseña" htmlFor="password">
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          maxLength={128}
          required
        />
      </Field>
      {state.error ? (
        <Alert variant="destructive" className="flex flex-col gap-2">
          <span>{state.error}</span>
          {state.suggestCode ? (
            <button
              type="button"
              onClick={onUseCode}
              className="self-start font-medium underline underline-offset-4"
            >
              Entrar con un código
            </button>
          ) : null}
        </Alert>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Entrando…
          </>
        ) : (
          'Entrar'
        )}
      </Button>
      <Link
        href="/login/forgot"
        className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        ¿Olvidaste tu contraseña?
      </Link>
    </form>
  );
}

function CodeForm({ next }: { next: string }) {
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
  const [channel, setChannel] = useRemembered(
    CHANNEL_KEY,
    ['sms', 'whatsapp', 'email'] as const,
    'sms',
  );
  const [destination, setDestination] = useState('');
  const [complete, setComplete] = useState(false);
  const resendIn = useSecondsUntil(challenge?.resendAvailableAt);
  const isEmail = channel === 'email';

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
          <CodeField
            key={challenge.challengeId}
            onChange={setComplete}
            onComplete={() => formRef.current?.requestSubmit()}
            disabled={pending}
          />
        </>
      ) : (
        <>
          <Field label="Recibir el código por" htmlFor="channel-select">
            <Select
              id="channel-select"
              value={channel}
              onChange={(event) => setChannel(event.target.value as 'sms' | 'whatsapp' | 'email')}
            >
              <option value="sms">SMS</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Correo</option>
            </Select>
          </Field>
          <Field
            label={isEmail ? 'Correo' : 'Teléfono'}
            htmlFor="destination-input"
            hint={isEmail ? undefined : 'Ejemplo: 0412-1234567'}
          >
            <Input
              id="destination-input"
              maxLength={254}
              minLength={3}
              type={isEmail ? 'email' : 'tel'}
              inputMode={isEmail ? 'email' : 'tel'}
              autoComplete={isEmail ? 'email' : 'tel'}
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            />
          </Field>
        </>
      )}
      {state.error ? <Alert variant="destructive">{state.error}</Alert> : null}
      <Button type="submit" disabled={pending || (!!challenge && !complete)}>
        {pending ? 'Un momento…' : challenge ? 'Verificar y entrar' : 'Enviar código'}
      </Button>
      {challenge ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <button
            type="submit"
            name="resend"
            value="1"
            formNoValidate
            disabled={pending || resendIn > 0}
            className="font-medium underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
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

/** Six digits only; submits by itself once the sixth is typed. */
function CodeField({
  onChange,
  onComplete,
  disabled,
}: {
  onChange: (complete: boolean) => void;
  onComplete: () => void;
  disabled: boolean;
}) {
  const [code, setCode] = useState('');
  return (
    <Field label="Código de 6 dígitos" htmlFor="code">
      <Input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        className="text-center font-mono text-lg tracking-[0.5em]"
        value={code}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          onChange(digits.length === 6);
          if (digits.length === 6 && !disabled) setTimeout(onComplete, 0);
        }}
      />
    </Field>
  );
}
