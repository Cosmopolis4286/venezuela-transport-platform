import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { requirePlatformPermission } from '@/lib/server/session';
import { scanQr } from './actions';

export const metadata: Metadata = { title: 'Escáner del personal' };

/**
 * Staff and vehicle QR reader for platform staff (ADR-092). A hardware or phone scanner that
 * types the code works as is: it fills the field and sends Enter.
 */
export default async function ScannerPage() {
  await requirePlatformPermission('credentials.read');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Escáner del personal</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lee la credencial de un trabajador (empieza por VTPS1.) o la calcomanía de un vehículo
          (VTPV1.) de cualquier empresa. Pega el contenido del código o usa un lector que escriba en
          el campo; cada lectura queda registrada.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Leer un código</CardTitle>
          <ActionForm action={scanQr} resetOnSuccess>
            <Input
              name="qr"
              maxLength={100}
              minLength={10}
              required
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder="VTPS1.… o VTPV1.…"
              aria-label="Contenido del código QR"
              className="font-mono"
            />
            <SubmitButton>Verificar</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
