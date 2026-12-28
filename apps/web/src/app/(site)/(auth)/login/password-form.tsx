'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { PasswordInput } from '@/components/auth/password-input';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { formatCountdown, suggestEmail } from '@/lib/login-hints';
import { loginWithPassword, type PasswordState } from '../actions';
import { Turnstile } from './turnstile';
import { useCountdown } from './use-remembered';

export function PasswordForm({ next, onUseCode }: { next: string; onUseCode: () => void }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(
    loginWithPassword,
    initialFormState,
  );
  const [checked, setChecked] = useState(false);
  // Controlled, so the e-mail survives the form reset after a wrong password.
  const [email, setEmail] = useState('');
  // A lockout counts down on screen; the button comes back by itself when it ends.
  const locked = useCountdown(state.lockedForSeconds, state);
  const invalid = Boolean(state.error);
  // A captcha answer is good once: a fresh widget after every attempt.
  const [round, setRound] = useState(0);
  return (
    <form
      action={(formData) => {
        setRound((value) => value + 1);
        action(formData);
      }}
      className="flex flex-col gap-4"
    >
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
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'login-error' : undefined}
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
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'login-error' : undefined}
        />
      </Field>
      {state.captchaRequired ? <Turnstile key={round} /> : null}
      {state.error ? (
        <Alert
          variant="destructive"
          id="login-error"
          className="flex flex-col gap-2 motion-safe:animate-shake"
        >
          <span>
            {state.lockedForSeconds
              ? 'Demasiados intentos fallidos. Por seguridad esperamos un poco antes de dejarte intentar de nuevo.'
              : state.error}
          </span>
          {locked > 0 ? (
            <span className="font-mono text-lg tabular-nums" aria-live="off">
              {formatCountdown(locked)}
            </span>
          ) : null}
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
      <Button type="submit" disabled={pending || locked > 0}>
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Entrando…
          </>
        ) : locked > 0 ? (
          `Espera ${formatCountdown(locked)}`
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
