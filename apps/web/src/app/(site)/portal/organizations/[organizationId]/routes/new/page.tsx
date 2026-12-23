import {
  modesFor,
  type OrganizationMembershipSummary,
  type RiverTransportSettings,
  type Stop,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { RouteEditor } from '@/components/portal/route-editor';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { createRoute } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function NewRoutePage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/routes/new'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <NewRoute params={params} />
    </Suspense>
  );
}

async function NewRoute({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'routes.manage');
  const [{ organization }, stops, river] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(`/organizations/${encodeURIComponent(organizationId)}`),
    apiFetch<Stop[]>('/stops'),
    apiFetch<RiverTransportSettings>('/river-transport'),
  ]);
  // Boats are offered only while an administrator has river transport on (ADR-179).
  const modes = modesFor(organization.type).filter((mode) => mode !== 'boat' || river.enabled);
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Nueva ruta</PageTitle>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Recorrido</CardTitle>
            <CardDescription>
              La ruta se crea como borrador. Después agregas precios y horarios y la publicas.
              ¿Falta una terminal o parada? Pídela a la administración de la plataforma.
            </CardDescription>
          </div>
          <RouteEditor
            action={createRoute}
            hidden={{ organizationId: organization.id }}
            stops={stops}
            modes={modes}
            submitLabel="Crear ruta"
          />
        </CardContent>
      </Card>
    </>
  );
}
