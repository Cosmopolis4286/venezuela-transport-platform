import { runsRoutes, type OrganizationMembershipSummary } from '@vtp/shared-types';
import { Building2, LogOut } from 'lucide-react';
import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import type { NavItem } from '@/components/layout/dashboard-shell';
import { UserBadge } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';
import { Button } from '@/components/ui/button';
import { logout } from '@/app/(site)/portal/actions';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

/** The sections of an organization, limited to what the member's role can open (the API checks the same). */
function sections(membership: OrganizationMembershipSummary): NavItem[] {
  const { organization, permissions } = membership;
  const base = `/portal/organizations/${organization.id}`;
  const can = (permission: string) => (permissions as string[]).includes(permission);
  const routes = runsRoutes(organization.type);
  return [
    { href: base, label: 'Resumen', icon: 'dashboard', exact: true },
    ...(routes && can('bookings.view')
      ? [
          { href: `${base}/trips`, label: 'Viajes', icon: 'trips' },
          { href: `${base}/problems`, label: 'Incidencias', icon: 'problems' },
        ]
      : []),
    ...(routes && can('operations.dispatch')
      ? [{ href: `${base}/dispatch`, label: 'Despacho', icon: 'dispatch' }]
      : []),
    ...(organization.type === 'taxi_line' || organization.type === 'moto_line'
      ? [{ href: `${base}/taxi`, label: 'Taxis', icon: 'taxi' }]
      : []),
    ...(routes ? [{ href: `${base}/vehicles`, label: 'Flota', icon: 'fleet' }] : []),
    ...(routes && can('reports.view')
      ? [{ href: `${base}/reports`, label: 'Reportes', icon: 'metrics' }]
      : []),
    ...(routes && can('finance.view')
      ? [
          { href: `${base}/payments`, label: 'Cobros', icon: 'sales' },
          { href: `${base}/settlement`, label: 'Saldo', icon: 'money' },
        ]
      : []),
    ...(can('organization.manage')
      ? [{ href: `${base}/terminal-links`, label: 'Terminales', icon: 'settings' }]
      : []),
  ];
}

/** The organization's own panel (VenRuta Pro): its sections on the left, its card at the bottom. */
async function OrganizationShell({
  params,
  children,
}: {
  params: Promise<{ organizationId: string }>;
  children: React.ReactNode;
}) {
  const { organizationId } = await params;
  const membership = await requireOrganizationPermission(organizationId);
  const { organization } = membership;
  const name = organization.tradeName ?? organization.legalName;
  return (
    <BrandedDashboardShell
      homeHref={`/portal/organizations/${organization.id}`}
      homeLabel="Mis organizaciones"
      backHref="/portal"
      title={name}
      items={sections(membership)}
      labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú de la organización' }}
      sidebarFooter={
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 p-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal/10 text-teal">
              <Building2 className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-navy dark:text-foreground">
                {name}
              </span>
              <span className="block text-xs text-muted-foreground">Portal del proveedor</span>
            </span>
          </div>
          <form action={logout}>
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </Button>
          </form>
        </div>
      }
      topBar={
        <Suspense fallback={<span className="h-8" />}>
          <UserBadge />
        </Suspense>
      }
    >
      <Suspense fallback={null}>
        <TermsNotice />
      </Suspense>
      {children}
    </BrandedDashboardShell>
  );
}

export default function OrganizationLayout({
  children,
  params,
}: LayoutProps<'/portal/organizations/[organizationId]'>) {
  return (
    <Suspense fallback={<div className="flex-1 bg-muted/30" />}>
      <OrganizationShell params={params}>{children}</OrganizationShell>
    </Suspense>
  );
}
