import type { RiverTransportSettings } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveRiverTransport } from './actions';

export const metadata: Metadata = { title: 'Transporte fluvial' };

/** On/off switch of river transport (boats), off by default (ADR-179). */
export default async function RiverTransportAdminPage() {
  await requirePlatformPermission('network.manage');
  const { enabled } = await apiFetch<RiverTransportSettings>('/admin/river-transport');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Transporte fluvial</PageTitle>
        <p className="text-sm text-muted-foreground">
          Mientras esté desactivado, las empresas no pueden crear ni publicar rutas ni registrar
          vehículos de tipo lancha, y las lanchas no aparecen en las búsquedas ni en el catálogo. Lo
          que ya se creó se conserva y vuelve a verse si lo activas de nuevo.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Estado: {enabled ? 'activo' : 'desactivado'}</CardTitle>
          <ActionForm action={saveRiverTransport}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked={enabled} />
              Transporte fluvial activo
            </label>
            <SubmitButton
              confirm={
                enabled
                  ? 'Si desmarcas la casilla, las lanchas dejan de aparecer en las búsquedas y las empresas no podrán crear ni publicar rutas fluviales. Lo ya creado se conserva. Si la dejas marcada, no cambia nada.'
                  : undefined
              }
              confirmTitle="¿Guardar el transporte fluvial?"
              confirmLabel="Sí, guardar"
            >
              Guardar
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
