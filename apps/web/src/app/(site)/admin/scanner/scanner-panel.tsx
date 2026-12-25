'use client';

import { useCallback } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { QrCamera } from '@/components/portal/qr-camera';
import { Input } from '@/components/ui/input';
import type { FormState } from '@/lib/form-state';

/**
 * The staff and vehicle reader: the camera of the phone or computer, or the code pasted (or typed
 * by a hardware reader). A code read by the camera is sent through the same form, so the
 * result and the audit are the same either way.
 */
export function ScannerPanel({
  action,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
}) {
  const onScan = useCallback((data: string) => {
    const input = document.getElementById('qr-input');
    if (!(input instanceof HTMLInputElement)) return;
    input.value = data;
    input.form?.requestSubmit();
    navigator.vibrate?.(60);
  }, []);
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <QrCamera
        onScan={onScan}
        hint="Apunta la cámara a la credencial del trabajador o a la calcomanía del vehículo."
      />
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          ¿Sin cámara, o con un lector que escribe? Pega o escribe el contenido del código.
        </p>
        <ActionForm action={action} resetOnSuccess>
          <Input
            id="qr-input"
            name="qr"
            maxLength={100}
            minLength={10}
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="VTPS1.… o VTPV1.…"
            aria-label="Contenido del código QR"
            className="font-mono"
          />
          <SubmitButton>Verificar</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
