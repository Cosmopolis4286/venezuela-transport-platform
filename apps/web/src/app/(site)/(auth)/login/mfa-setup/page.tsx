import type { MfaStatus } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/server/api';
import { MfaCard } from '@/app/(site)/portal/(general)/account/security/mfa-card';

export const metadata: Metadata = { title: 'Activa la verificación en dos pasos' };

/**
 * Where platform staff land when the server requires two-step verification (ADR-360) and theirs
 * is off. Only the calls the API leaves open for them are made here.
 */
async function MfaSetup() {
  const status = await apiFetch<MfaStatus>('/me/mfa');
  if (status.enabled) redirect('/admin');
  return (
    <div className="flex flex-col gap-4">
      <Alert>
        Para trabajar en la administración de la plataforma necesitas la verificación en dos pasos.
        Actívala ahora; toma un minuto.
      </Alert>
      <MfaCard status={status} />
    </div>
  );
}

export default function MfaSetupPage() {
  return (
    <Suspense>
      <MfaSetup />
    </Suspense>
  );
}
