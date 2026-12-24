import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import { UserCard, UserMenu } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';
import { portalNavGroups } from '@/lib/portal-menu';
import { portalKind } from '@/lib/server/portal-access';
import { getCurrentUser } from '@/lib/server/session';

/**
 * Signed-in area. proxy.ts redirects visitors without a session; every page re-checks via the API.
 * Operators (members of an organization with a desk role) see the operator portal; everyone else
 * (passengers, drivers, staff without an organization) gets their own account area.
 */
export default function PortalGeneralLayout({ children }: { children: React.ReactNode }) {
  return (
    // usePathname (active link) reads the request: the shell renders behind a boundary.
    <Suspense fallback={<div className="flex-1 bg-muted/30" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  await getCurrentUser();
  const kind = await portalKind();
  return (
    <BrandedDashboardShell
      homeHref="/portal"
      homeLabel="Sitio público"
      title={
        kind === 'operator'
          ? 'Portal de operadores'
          : kind === 'driver'
            ? 'Panel del conductor'
            : 'Mi panel'
      }
      groups={portalNavGroups(kind)}
      labels={{
        openMenu: 'Abrir menú',
        closeMenu: 'Cerrar menú',
        menu: kind === 'operator' ? 'Menú del portal' : 'Menú de navegación',
      }}
      sidebarFooter={
        <Suspense fallback={<p className="text-sm text-muted-foreground">…</p>}>
          <UserCard />
        </Suspense>
      }
      topBar={
        <Suspense fallback={<span className="h-8" />}>
          <UserMenu />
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
