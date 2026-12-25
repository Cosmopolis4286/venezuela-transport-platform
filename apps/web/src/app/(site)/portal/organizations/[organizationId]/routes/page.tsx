import { ROUTE_STATUS_LABELS, TRANSPORT_MODE_LABELS, type RouteSummary } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Input } from '@/components/ui/input';
import { countRoutes, filterRoutes, routeIssue, type RouteView } from '@/lib/portal-routes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

export default function RoutesPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/routes'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const query = await searchParams;
  const view: RouteView =
    (['active', 'draft', 'inactive', 'attention'] as const).find((v) => v === query.show) ?? 'all';
  const q = (typeof query.q === 'string' ? query.q : '').slice(0, 60);
  const { organization, permissions } = await requireOrganizationPermission(organizationId);
  return (
    <>
      <PageTitle>Rutas</PageTitle>
      <Routes
        organizationId={organization.id}
        canManage={permissions.includes('routes.manage')}
        view={view}
        q={q}
      />
    </>
  );
}

async function Routes({
  organizationId,
  canManage,
  view,
  q,
}: {
  organizationId: string;
  canManage: boolean;
  view: RouteView;
  q: string;
}) {
  const routes = await apiFetch<RouteSummary[]>(`/organizations/${organizationId}/routes`);
  const counts = countRoutes(routes);
  const shown = filterRoutes(routes, view, q);
  const href = (show: RouteView) => {
    const params = new URLSearchParams();
    if (show !== 'all') params.set('show', show);
    if (q) params.set('q', q);
    const qs = params.toString();
    return `/portal/organizations/${organizationId}/routes${qs ? `?${qs}` : ''}`;
  };
  const tabs: { value: RouteView; label: string; count: number }[] = [
    { value: 'all', label: 'Todas', count: counts.all },
    { value: 'active', label: 'Activas', count: counts.active },
    { value: 'draft', label: 'Borradores', count: counts.draft },
    { value: 'inactive', label: 'Inactivas', count: counts.inactive },
    { value: 'attention', label: 'Necesitan atención', count: counts.attention },
  ];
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
        {routes.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Estado">
              {tabs.map((tab) => (
                <Link
                  key={tab.value}
                  role="tab"
                  aria-selected={view === tab.value}
                  href={href(tab.value)}
                  className={
                    'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                    (view === tab.value ? 'border-primary bg-primary/10 font-medium' : '')
                  }
                >
                  {tab.label} <span className="tabular-nums">({tab.count})</span>
                </Link>
              ))}
            </div>
            {routes.length > 5 ? (
              <form className="flex flex-wrap items-center gap-2" role="search">
                {view !== 'all' ? <input type="hidden" name="show" value={view} /> : null}
                <Input
                  name="q"
                  type="search"
                  defaultValue={q}
                  placeholder="Buscar por nombre o ciudad"
                  aria-label="Buscar una ruta"
                  className="max-w-sm"
                />
                <Button type="submit" variant="outline" size="sm">
                  Buscar
                </Button>
              </form>
            ) : null}
          </>
        ) : null}
        {routes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aún no hay rutas.{canManage ? ' Crea la primera con «Nueva ruta».' : ''}
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguna ruta coincide con este filtro.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {shown.map((route) => (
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
                  {routeIssue(route) ? (
                    <p className="text-sm text-amber-700 dark:text-amber-400">
                      {routeIssue(route)}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
