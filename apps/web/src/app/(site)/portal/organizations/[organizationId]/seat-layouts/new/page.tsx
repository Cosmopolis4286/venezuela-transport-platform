import type { OrganizationMembershipSummary } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { SeatLayoutEditor } from '@/components/portal/seat-layout-editor';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { createSeatLayout } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function NewSeatLayoutPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/seat-layouts/new'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <NewSeatLayout params={params} />
    </Suspense>
  );
}

async function NewSeatLayout({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'fleet.manage');
  const { organization } = await apiFetch<OrganizationMembershipSummary>(
    `/organizations/${encodeURIComponent(organizationId)}`,
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Nuevo mapa de puestos</PageTitle>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Distribución</CardTitle>
            <CardDescription>
              Crea un plano por cada tipo de unidad que usas. Luego asígnalo a los horarios para que
              los pasajeros elijan su puesto.
            </CardDescription>
          </div>
          <SeatLayoutEditor
            action={createSeatLayout}
            hidden={{ organizationId: organization.id }}
            submitLabel="Crear mapa"
          />
        </CardContent>
      </Card>
    </>
  );
}
