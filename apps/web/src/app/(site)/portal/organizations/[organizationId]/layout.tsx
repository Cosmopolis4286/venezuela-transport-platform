import { runsRoutes, type OrganizationMembershipSummary } from '@vtp/shared-types';
import { Suspense } from 'react';
import { OrgTabs } from '@/components/portal/org-tabs';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

/** The tabs of an organization, limited to what the member's role can open (the API checks the same). */
async function Tabs({ organizationId }: { organizationId: string }) {
  const { organization, permissions }: OrganizationMembershipSummary =
    await requireOrganizationPermission(organizationId);
  const base = `/portal/organizations/${organization.id}`;
  const can = (permission: string) => (permissions as string[]).includes(permission);
  const routes = runsRoutes(organization.type);
  const items = [
    { href: base, label: 'Resumen', exact: true },
    ...(routes && can('bookings.view')
      ? [
          { href: `${base}/trips`, label: 'Viajes' },
          { href: `${base}/problems`, label: 'Problemas' },
        ]
      : []),
    ...(routes && can('operations.dispatch')
      ? [{ href: `${base}/dispatch`, label: 'Despacho' }]
      : []),
    ...(organization.type === 'taxi_line' || organization.type === 'moto_line'
      ? [{ href: `${base}/taxi`, label: 'Taxis' }]
      : []),
    ...(routes ? [{ href: `${base}/vehicles`, label: 'Vehículos' }] : []),
    ...(routes && can('reports.view') ? [{ href: `${base}/reports`, label: 'Reportes' }] : []),
    ...(routes && can('finance.view')
      ? [
          { href: `${base}/payments`, label: 'Cobros' },
          { href: `${base}/settlement`, label: 'Saldo' },
        ]
      : []),
    ...(can('organization.manage')
      ? [{ href: `${base}/terminal-links`, label: 'Terminales' }]
      : []),
  ];
  return items.length > 1 ? <OrgTabs items={items} /> : null;
}

export default function OrganizationLayout({
  children,
  params,
}: LayoutProps<'/portal/organizations/[organizationId]'>) {
  return (
    <>
      <Suspense fallback={<div className="h-12 rounded-lg border bg-background" />}>
        <OrgTabsLoader params={params} />
      </Suspense>
      {children}
    </>
  );
}

async function OrgTabsLoader({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  return <Tabs organizationId={organizationId} />;
}
