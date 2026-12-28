'use client';

import type { MfaStatus } from '@vtp/shared-types';
import { Copy, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useState, useTransition } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { qrSvg } from '@/lib/qr-svg';
import { disableMfa, enableMfa, renewMfaCodes, startMfa, type MfaState } from '../actions';

/** Two-step verification with an authenticator app (ADR-352). */
export function MfaCard({ status }: { status: MfaStatus }) {
  return (
    <Card id="dos-pasos" className="scroll-mt-20">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Verificación en dos pasos</CardTitle>
            <CardDescription>
              Además de tu contraseña o código, pedimos un código de 6 dígitos de una app como
              Google Authenticator, Authy o 1Password. Aunque alguien robe tu contraseña, no podrá
              entrar.
            </CardDescription>
          </div>
          <Badge variant={status.enabled ? 'success' : 'outline'}>
            {status.enabled ? 'Activa' : 'Desactivada'}
          </Badge>
        </div>
        {!status.available ? (
          <Alert>Todavía no está disponible en este servidor.</Alert>
        ) : status.enabled ? (
          <Enabled status={status} />
        ) : (
          <TurnOn />
        )}
      </CardContent>
    </Card>
  );
}

function TurnOn() {
  const [started, setStarted] = useState<MfaState>({});
  const [pending, start] = useTransition();
  const [state, action, enabling] = useActionState<MfaState, FormData>(enableMfa, {});
  const setup = state.setup ?? started.setup;
  const router = useRouter();
  if (state.recoveryCodes) {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="success">Listo: la verificación en dos pasos está activa.</Alert>
        <RecoveryCodes codes={state.recoveryCodes} />
        <Button type="button" className="self-start" onClick={() => router.refresh()}>
          Ya guardé mis códigos
        </Button>
      </div>
    );
  }
  if (!setup) {
    return (
      <div className="flex flex-col gap-2">
        {started.error ? <Alert variant="destructive">{started.error}</Alert> : null}
        <Button
          type="button"
          className="self-start"
          disabled={pending}
          onClick={() => start(async () => setStarted(await startMfa()))}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <ShieldCheck className="h-4 w-4" aria-hidden />
          )}
          Activar
        </Button>
      </div>
    );
  }
  const qr = qrSvg(setup.otpauthUrl, 2);
  return (
    <form action={action} className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm">
        <li>
          Escanea este código con tu app de autenticación.
          <svg
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            role="img"
            aria-label="Código QR para tu app de autenticación"
            shapeRendering="crispEdges"
            className="mt-2 h-44 w-44 rounded-md border bg-white p-1"
          >
            <path d={qr.path} fill="#000" />
          </svg>
          <p className="mt-2 text-xs text-muted-foreground">
            ¿No puedes escanear? Escribe esta clave en la app:{' '}
            <code className="font-mono break-all text-foreground">{setup.secret}</code>
          </p>
        </li>
        <li>Escribe aquí el código de 6 dígitos que muestra la app.</li>
      </ol>
      <Field label="Código de 6 dígitos" htmlFor="mfa-code">
        <Input
          id="mfa-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          aria-invalid={Boolean(state.error) || undefined}
          className="max-w-40 text-center font-mono text-lg tracking-[0.3em]"
        />
      </Field>
      {state.error ? <Alert variant="destructive">{state.error}</Alert> : null}
      <Button type="submit" className="self-start" disabled={enabling}>
        {enabling ? 'Verificando…' : 'Confirmar y activar'}
      </Button>
    </form>
  );
}

function Enabled({ status }: { status: MfaStatus }) {
  const [renewed, renew, renewing] = useActionState<MfaState, FormData>(renewMfaCodes, {});
  const [off, turnOff, turningOff] = useActionState<MfaState, FormData>(disableMfa, {});
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Te quedan <strong className="text-foreground">{status.recoveryCodesLeft}</strong> códigos de
        recuperación. Sirven si pierdes el teléfono.
      </p>
      {renewed.recoveryCodes ? <RecoveryCodes codes={renewed.recoveryCodes} /> : null}
      <details className="rounded-lg border p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Códigos de recuperación nuevos
        </summary>
        <form action={renew} className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Los anteriores dejan de servir. Confirma con un código de tu app.
          </p>
          <Field label="Código de 6 dígitos" htmlFor="mfa-renew">
            <Input
              id="mfa-renew"
              name="code"
              inputMode="numeric"
              maxLength={6}
              required
              className="max-w-40 font-mono"
            />
          </Field>
          {renewed.error ? <Alert variant="destructive">{renewed.error}</Alert> : null}
          <Button type="submit" variant="outline" className="self-start" disabled={renewing}>
            Generar códigos nuevos
          </Button>
        </form>
      </details>
      <details className="rounded-lg border border-destructive/30 p-4">
        <summary className="cursor-pointer text-sm font-medium text-destructive">
          Desactivar
        </summary>
        <form action={turnOff} className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Tu cuenta quedará protegida solo por tu contraseña o código. Confirma con un código de
            tu app o uno de recuperación.
          </p>
          <Field label="Código" htmlFor="mfa-off">
            <Input
              id="mfa-off"
              name="code"
              autoComplete="off"
              maxLength={23}
              required
              className="max-w-64 font-mono"
            />
          </Field>
          {off.error ? <Alert variant="destructive">{off.error}</Alert> : null}
          {off.success ? <Alert variant="success">{off.success}</Alert> : null}
          <Button type="submit" variant="destructive" className="self-start" disabled={turningOff}>
            Desactivar verificación en dos pasos
          </Button>
        </form>
      </details>
    </div>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <div className="flex items-center gap-2 font-medium">
        <KeyRound className="h-4 w-4" aria-hidden />
        Guarda tus códigos de recuperación
      </div>
      <p className="text-sm">
        Cada uno sirve una sola vez si pierdes tu teléfono. Guárdalos en un lugar seguro: no
        volveremos a mostrarlos.
      </p>
      <ul className="grid grid-cols-1 gap-1 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => {
          void navigator.clipboard?.writeText(codes.join('\n')).then(() => setCopied(true));
        }}
      >
        <Copy className="h-4 w-4" aria-hidden />
        {copied ? 'Copiados' : 'Copiar los códigos'}
      </Button>
    </div>
  );
}
