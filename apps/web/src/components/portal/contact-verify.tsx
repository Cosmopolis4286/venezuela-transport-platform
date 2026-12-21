'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  confirmContactCode,
  requestContactCode,
} from '@/app/(site)/portal/(general)/account/actions';

type Kind = 'email' | 'phone';

/**
 * Adds or verifies an e-mail or phone: asks for it (prefilled when there is one), sends a code,
 * and checks it. The API only marks a contact as verified after the code.
 */
export function ContactVerify({
  kind,
  current,
  verified,
}: {
  kind: Kind;
  current: string | null;
  verified: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current ?? '');
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [challenge, setChallenge] = useState<{ id: string; hint: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const label = kind === 'email' ? 'correo' : 'teléfono';

  const reset = () => {
    setOpen(false);
    setChallenge(null);
    setCode('');
    setError(null);
  };
  const send = () =>
    startTransition(async () => {
      setError(null);
      const result = await requestContactCode(kind === 'email' ? 'email' : channel, value);
      if (!result.ok) return setError(result.error);
      setChallenge({ id: result.challengeId, hint: result.hint });
    });
  const confirm = () =>
    startTransition(async () => {
      setError(null);
      if (!challenge) return;
      const result = await confirmContactCode(challenge.id, code);
      if (!result.ok) return setError(result.error ?? 'No pudimos verificar el código.');
      toast({ variant: 'success', description: `Verificamos tu ${label}.` });
      reset();
      router.refresh();
    });

  if (!open) {
    if (verified) return null;
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        {current ? `Verificar ${label}` : `Agregar ${label}`}
      </Button>
    );
  }
  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:max-w-md">
      {challenge ? (
        <>
          <p className="text-sm">
            Enviamos un código a <strong>{challenge.hint}</strong>. Escríbelo aquí:
          </p>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, '');
              setCode(next);
            }}
            aria-label={`Código de verificación del ${label}`}
            placeholder="000000"
            className="w-40 tracking-widest"
          />
        </>
      ) : (
        <>
          <Input
            type={kind === 'email' ? 'email' : 'tel'}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={kind === 'email' ? 'Correo a verificar' : 'Teléfono a verificar'}
            placeholder={kind === 'email' ? 'tu@correo.com' : '0412-1234567'}
            autoComplete={kind === 'email' ? 'email' : 'tel'}
          />
          {kind === 'phone' ? (
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={channel}
              onChange={(event) => setChannel(event.target.value as 'sms' | 'whatsapp')}
              aria-label="Recibir el código por"
            >
              <option value="sms">Por SMS</option>
              <option value="whatsapp">Por WhatsApp</option>
            </select>
          ) : null}
        </>
      )}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex gap-2">
        {challenge ? (
          <Button type="button" size="sm" disabled={pending || code.length < 6} onClick={confirm}>
            Verificar
          </Button>
        ) : (
          <Button type="button" size="sm" disabled={pending || !value.trim()} onClick={send}>
            Enviar código
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={reset}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
