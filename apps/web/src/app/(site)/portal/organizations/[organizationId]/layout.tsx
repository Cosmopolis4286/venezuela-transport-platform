import { ORGANIZATION_ROLE_LABELS, ORGANIZATION_TYPE_LABELS } from '@vtp/shared-types';
import { LogOut } from 'lucide-react';
import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import { UserMenu } from '@/components/layout/user-card';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { TermsNotice } from '@/components/portal/terms-notice';
import { Button } from '@/components/ui/button';
import { logout } from '@/app/(site)/portal/actions';
import { organizationNavGroups } from '@/lib/portal-menu';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { organizationOverview } from '@/lib/server/organization-overview';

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
  const overview = await organizationOverview(organization.id);
  const name = organization.tradeName ?? organization.legalName;
  return (
    <BrandedDashboardShell
      homeHref={`/portal/organizations/${organization.id}`}
      homeLabel="Mis organizaciones"
      backHref="/portal"
      title={name}
      subtitle={`${ORGANIZATION_TYPE_LABELS[organization.type]} · ${ORGANIZATION_ROLE_LABELS[membership.role]}`}
      groups={organizationNavGroups(membership, overview)}
      labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú de la organización' }}
      sidebarFooter={
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 p-2">
            <OrganizationLogo
              name={name}
              type={organization.type}
              logoUrl={organization.brandLogoUrl}
              className="h-10 w-10 rounded-lg"
            />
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
