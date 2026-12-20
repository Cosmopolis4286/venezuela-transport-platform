import {
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  runsRoutes,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { Building2, LogOut } from 'lucide-react';
import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import type { NavGroup, NavItem, NavLeaf } from '@/components/layout/dashboard-shell';
import { UserMenu } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';
import { Button } from '@/components/ui/button';
import { logout } from '@/app/(site)/portal/actions';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

/**
 * The sidebar of an organization: labelled groups with submenus, limited to what the member's role
 * can open (the API checks the same). A submenu with a single page shows as a plain link, and a
 * group with nothing the role can open does not appear.
 */
function sections(membership: OrganizationMembershipSummary): NavGroup[] {
  const { organization, permissions } = membership;
  const base = `/portal/organizations/${organization.id}`;
  const can = (permission: string) => (permissions as string[]).includes(permission);
  const routes = runsRoutes(organization.type);
  const taxiLine = organization.type === 'taxi_line' || organization.type === 'moto_line';

  /** A parent with its pages; one page alone is a link, none is nothing. */
  const entry = (label: string, icon: string, pages: (NavLeaf | false)[]): NavItem[] => {
    const children = pages.filter((page): page is NavLeaf => !!page);
    if (children.length === 0) return [];
    if (children.length === 1) return [{ ...children[0]!, label: children[0]!.label, icon }];
    return [{ href: children[0]!.href, label, icon, children }];
  };

  const groups: NavGroup[] = [
    { items: [{ href: base, label: 'Resumen', icon: 'dashboard', exact: true }] },
    {
      label: 'Operación',
      items: [
        ...entry('Viajes', 'trips', [
          routes &&
            can('bookings.view') && {
              href: `${base}/trips`,
              label: 'Salidas y pasajeros',
            },
          routes && can('bookings.view') && { href: `${base}/problems`, label: 'Incidencias' },
        ]),
        ...(routes && can('operations.dispatch')
          ? [{ href: `${base}/dispatch`, label: 'Despacho', icon: 'dispatch' }]
          : []),
        ...(taxiLine ? [{ href: `${base}/taxi`, label: 'Taxis', icon: 'taxi' }] : []),
        ...(routes && can('parcels.handle')
          ? [{ href: `${base}/parcels`, label: 'Encomiendas', icon: 'parcels' }]
          : []),
      ],
    },
    {
      label: 'Recursos',
      items: routes ? [{ href: `${base}/vehicles`, label: 'Flota', icon: 'fleet' }] : [],
    },
    {
      label: 'Finanzas',
      items: entry('Finanzas', 'money', [
        routes && can('finance.view') && { href: `${base}/payments`, label: 'Cobros' },
        routes && can('finance.view') && { href: `${base}/settlement`, label: 'Saldo' },
        routes && can('reports.view') && { href: `${base}/reports`, label: 'Reportes' },
      ]),
    },
    {
      label: 'Organización',
      items: can('organization.manage')
        ? [{ href: `${base}/terminal-links`, label: 'Terminales', icon: 'settings' }]
        : [],
    },
    {
      label: 'Ayuda',
      items: [{ href: `${base}/help`, label: 'Ayuda y soporte', icon: 'help' }],
    },
  ];
  return groups.filter((group) => group.items.length > 0);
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
      subtitle={`${ORGANIZATION_TYPE_LABELS[organization.type]} · ${ORGANIZATION_ROLE_LABELS[membership.role]}`}
      groups={sections(membership)}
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
          <UserMenu subtitle={`Rol: ${ORGANIZATION_ROLE_LABELS[membership.role]}`} />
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
