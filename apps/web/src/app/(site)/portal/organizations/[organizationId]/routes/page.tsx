import { ROUTE_STATUS_LABELS, TRANSPORT_MODE_LABELS, type RouteSummary } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

export default function RoutesPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/routes'>) {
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
      <PageTitle>Rutas</PageTitle>
      <Routes organizationId={organization.id} canManage={permissions.includes('routes.manage')} />
    </>
  );
}

async function Routes({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const routes = await apiFetch<RouteSummary[]>(`/organizations/${organizationId}/routes`);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Rutas ({routes.length})</CardTitle>
            <CardDescription>Recorridos, precios y horarios que ven los pasajeros.</CardDescription>
          </div>
          {canManage ? (
            <Button asChild size="sm">
              <Link href={`/portal/organizations/${organizationId}/routes/new`}>Nueva ruta</Link>
            </Button>
          ) : null}
        </div>
        {routes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay rutas.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {routes.map((route) => (
              <li key={route.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/portal/organizations/${organizationId}/routes/${route.id}`}
                      className="font-medium hover:underline"
                    >
                      {route.name}
                    </Link>
                    <Badge
                      variant={statusVariant(route.status === 'draft' ? 'pending' : route.status)}
                    >
                      {ROUTE_STATUS_LABELS[route.status]}
                    </Badge>
                    <Badge variant="outline">{TRANSPORT_MODE_LABELS[route.mode]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {route.origin.city} → {route.destination.city} · {route.stopCount} paradas ·{' '}
                    {route.scheduleCount} horarios
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
