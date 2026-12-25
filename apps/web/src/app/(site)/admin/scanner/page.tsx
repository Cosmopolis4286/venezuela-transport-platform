import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { requirePlatformPermission } from '@/lib/server/session';
import { scanQr } from './actions';
import { ScannerPanel } from './scanner-panel';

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
          (VTPV1.) de cualquier empresa. Usa la cámara, pega el contenido del código o usa un lector
          que escriba en el campo; cada lectura queda registrada.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Leer un código</CardTitle>
          <ScannerPanel action={scanQr} />
        </CardContent>
      </Card>
    </>
  );
}
