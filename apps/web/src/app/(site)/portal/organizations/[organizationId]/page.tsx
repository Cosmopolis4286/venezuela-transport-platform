import {
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  VEHICLE_AVAILABILITY_LABELS,
  runsRoutes,
  type FleetVehicle,
  type OrganizationMember,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { OrgDashboard, dashboardDate } from '@/components/portal/org-dashboard';
import { OrgHeader, OrgQuickActions, type OrgQuickAction } from '@/components/portal/org-header';
import { OnDemandPanel } from '@/components/portal/on-demand-panel';
import { OrgAtAGlance, OrgAttention, OrgSetup } from '@/components/portal/org-overview';
import { OrgTodo } from '@/components/portal/org-todo';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ORGANIZATION_STATUS_LABELS, statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { organizationOverview } from '@/lib/server/organization-overview';

export default function OrganizationPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Organization params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Organization({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  // A page the member's role cannot open sends them back here (organization-access.ts).
  const denied = (await searchParams).denied === '1';
  const membership = await requireOrganizationPermission(organizationId);
  const { organization, role, permissions } = membership;
  const canViewMembers = permissions.includes('members.view');
  const operates = runsRoutes(organization.type);
  const onDemandLine = organization.type === 'taxi_line' || organization.type === 'moto_line';
  const [overview, teamCount, fares] = await Promise.all([
    organizationOverview(organization.id),
    canViewMembers && !operates
      ? apiFetch<OrganizationMember[]>(`/organizations/${organizationId}/members`).then(
          (members) => members.length,
        )
      : null,
    onDemandLine
      ? apiFetch<unknown[]>(`/organizations/${organizationId}/taxi/stretch-fares`)
          .then((list) => list.length)
          .catch(() => null)
      : null,
  ]);
  const base = `/portal/organizations/${organization.id}`;
  const panel = {
    base,
    permissions,
    hasSeatMaps: organization.type !== 'moto_line',
    runsRoutes: operates,
    onDemand: onDemandLine ? { fares: fares ?? 0 } : undefined,
  };

  const name = organization.tradeName ?? organization.legalName;
  return (
    <>
      <div className="flex flex-col gap-3">
        <OrgHeader
          title={runsRoutes(organization.type) ? 'Panel de transporte' : 'Organización'}
          name={name}
          date={dashboardDate()}
          statusLabel={ORGANIZATION_STATUS_LABELS[organization.status]}
          statusTone={statusVariant(organization.status)}
          operatedByPlatform={organization.operatedByPlatform}
          typeLabel={ORGANIZATION_TYPE_LABELS[organization.type]}
          legalName={organization.legalName}
          rif={organization.rif}
          city={organization.city ?? null}
          roleLabel={ORGANIZATION_ROLE_LABELS[role]}
          brandLogoUrl={organization.brandLogoUrl}
          organizationType={organization.type}
          logoHref={permissions.includes('organization.manage') ? `${base}/brand` : null}
        />
        {denied ? (
          <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
            Tu rol ({ORGANIZATION_ROLE_LABELS[role]}) no permite abrir esa sección. Pídele al dueño
            o a un administrador de la organización que cambie tu rol si la necesitas.
          </p>
        ) : null}
        {organization.status === 'pending_review' ? (
          <p className="text-sm text-muted-foreground">
            La administración está revisando esta organización. Mientras tanto puedes invitar a tu
            equipo.{' '}
            <Link
              className="font-medium underline"
              href={`/portal/organizations/${organization.id}/start`}
            >
              Ver los primeros pasos
            </Link>
            .
          </p>
        ) : null}
      </div>

      {overview ? <OrgSetup overview={overview} {...panel} /> : null}
      {overview ? <OrgAttention overview={overview} {...panel} /> : null}

      {operates && organization.status === 'active' ? (
        <Suspense fallback={null}>
          <OrgTodo membership={membership} />
        </Suspense>
      ) : null}

      {operates ? (
        <QuickActions base={base} permissions={permissions} onDemand={onDemandLine} />
      ) : null}

      {onDemandLine && permissions.includes('operations.dispatch') ? (
        <Suspense fallback={<LoadingBlock />}>
          <OnDemandPanel
            organizationId={organization.id}
            fares={fares}
            drivers={overview?.drivers ?? null}
          />
        </Suspense>
      ) : operates &&
        (permissions.includes('bookings.view') || permissions.includes('reports.view')) ? (
        <Suspense fallback={<LoadingBlock />}>
          <OrgDashboard membership={membership} />
        </Suspense>
      ) : (
        <PortalStats>
          <PortalStat label="Estado" value={ORGANIZATION_STATUS_LABELS[organization.status]} />
          <PortalStat label="Tu rol" value={ORGANIZATION_ROLE_LABELS[role]} />
          <PortalStat label="Tipo" value={ORGANIZATION_TYPE_LABELS[organization.type]} />
          {teamCount !== null ? (
            <PortalStat label="Equipo" value={teamCount} note="personas" />
          ) : null}
        </PortalStats>
      )}

      {operates && permissions.includes('operations.dispatch') ? (
        <Suspense fallback={null}>
          <StoppedVehicles organizationId={organization.id} />
        </Suspense>
      ) : null}

      {overview ? <OrgAtAGlance overview={overview} {...panel} /> : null}
      {!canViewMembers && !operates ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Tu rol no permite gestionar el equipo de esta organización.
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

/** The things an operator does every day, one tap away, only those the role may open. */
function QuickActions({
  base,
  permissions,
  onDemand,
}: {
  base: string;
  permissions: readonly string[];
  onDemand: boolean;
}) {
  const all: (OrgQuickAction & { permission: string })[] = onDemand
    ? [
        // A taxi or moto line works from its request board, not from scheduled departures (ADR-313).
        {
          permission: 'operations.dispatch',
          key: 'dispatch',
          label: 'Atender solicitudes',
          href: `${base}/taxi`,
        },
        {
          permission: 'routes.manage',
          key: 'routes',
          label: 'Tarifas por tramo',
          href: `${base}/taxi`,
        },
        { permission: 'finance.view', key: 'payments', label: 'Pagos', href: `${base}/payments` },
        { permission: 'reports.view', key: 'reports', label: 'Reportes', href: `${base}/reports` },
      ]
    : [
        {
          permission: 'operations.dispatch',
          key: 'dispatch',
          label: 'Despachar viajes',
          href: `${base}/dispatch`,
        },
        {
          permission: 'bookings.view',
          key: 'trips',
          label: 'Viajes y reservas',
          href: `${base}/trips`,
        },
        {
          permission: 'routes.manage',
          key: 'routes',
          label: 'Crear ruta',
          href: `${base}/routes/new`,
        },
        {
          permission: 'bookings.view',
          key: 'problems',
          label: 'Incidencias',
          href: `${base}/problems`,
        },
        { permission: 'finance.view', key: 'payments', label: 'Pagos', href: `${base}/payments` },
        { permission: 'reports.view', key: 'reports', label: 'Reportes', href: `${base}/reports` },
      ];
  return (
    <OrgQuickActions actions={all.filter((action) => permissions.includes(action.permission))} />
  );
}

/** Units that do not run today (broken down or in maintenance), so nobody assigns them (ADR-150). */
async function StoppedVehicles({ organizationId }: { organizationId: string }) {
  const vehicles = await apiFetch<FleetVehicle[]>(`/organizations/${organizationId}/vehicles`);
  const stopped = vehicles.filter((v) => v.active && v.availability !== 'available');
  if (stopped.length === 0) return null;
  return (
    <Card className="border-destructive/40">
      <CardContent className="flex flex-col gap-3 p-6">
        <CardTitle>Unidades paradas ({stopped.length})</CardTitle>
        <ul className="flex flex-col gap-1 text-sm">
          {stopped.map((vehicle) => (
            <li key={vehicle.id}>
              <span className="font-medium">{vehicle.plate}</span> ·{' '}
              {VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}
              {vehicle.availabilityNote ? `: ${vehicle.availabilityNote}` : ''}
            </li>
          ))}
        </ul>
        <Link
          href={`/portal/organizations/${organizationId}/vehicles`}
          className="text-sm text-primary hover:underline"
        >
          Cambiar el estado en «Vehículos»
        </Link>
      </CardContent>
    </Card>
  );
}
