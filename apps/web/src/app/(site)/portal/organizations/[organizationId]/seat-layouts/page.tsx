import type { SeatLayout } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

export default function SeatLayoutsPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/seat-layouts'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(organizationId);
  return (
    <>
      <PageTitle>Mapas de puestos</PageTitle>
      <SeatLayouts
        organizationId={organization.id}
        canManage={permissions.includes('fleet.manage')}
      />
    </>
  );
}

async function SeatLayouts({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const layouts = await apiFetch<SeatLayout[]>(`/organizations/${organizationId}/seat-layouts`);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Mapas de puestos ({layouts.length})</CardTitle>
            <CardDescription>
              La distribución de cada tipo de unidad, para que los pasajeros elijan su puesto.
            </CardDescription>
          </div>
          {canManage ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/portal/organizations/${organizationId}/seat-layouts/new`}>
                Nuevo mapa
              </Link>
            </Button>
          ) : null}
        </div>
        {layouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay mapas de puestos.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {layouts.map((layout) => (
              <li
                key={layout.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <Link
                  href={`/portal/organizations/${organizationId}/seat-layouts/${layout.id}`}
                  className="font-medium hover:underline"
                >
                  {layout.name}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {layout.capacity} puestos · {layout.scheduleCount} horarios
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
