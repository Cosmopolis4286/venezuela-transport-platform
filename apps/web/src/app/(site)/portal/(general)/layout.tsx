import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import { UserCard, UserMenu } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';
import { isOperator } from '@/lib/server/portal-access';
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
  const operator = await isOperator();
  return (
    <BrandedDashboardShell
      homeHref="/portal"
      homeLabel="Sitio público"
      title={operator ? 'Portal de operadores' : 'Mi panel'}
      items={
        operator
          ? [
              { href: '/portal/bookings', label: 'Mis viajes', icon: 'tickets' },
              {
                href: '/portal',
                label: 'Mis organizaciones',
                icon: 'organizations',
                exact: true,
                alsoFor: ['/portal/organizations'],
              },
              { href: '/portal/road-reports', label: 'Estado de las vías', icon: 'problems' },
              { href: '/portal/account', label: 'Mi cuenta', icon: 'account' },
              { href: '/portal/help', label: 'Ayuda y soporte', icon: 'help' },
            ]
          : [
              { href: '/portal', label: 'Inicio', icon: 'dashboard', exact: true },
              { href: '/portal/bookings', label: 'Mis viajes', icon: 'tickets' },
              { href: '/portal/account', label: 'Mi cuenta', icon: 'account', exact: true },
              { href: '/portal/waitlist', label: 'Mi lista de espera', icon: 'trips' },
              { href: '/portal/road-reports', label: 'Estado de las vías', icon: 'problems' },
              { href: '/portal/help', label: 'Ayuda y soporte', icon: 'help' },
            ]
      }
      labels={{
        openMenu: 'Abrir menú',
        closeMenu: 'Cerrar menú',
        menu: operator ? 'Menú del portal' : 'Menú de navegación',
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
