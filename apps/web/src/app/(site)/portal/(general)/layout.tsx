import { Suspense } from 'react';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import { UserCard, UserMenu } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';

/** Signed-in area. proxy.ts redirects visitors without a session; every page re-checks via the API. */
export default function PortalGeneralLayout({ children }: { children: React.ReactNode }) {
  return (
    // usePathname (active link) reads the request: the shell renders behind a boundary.
    <Suspense fallback={<div className="flex-1 bg-muted/30" />}>
      <BrandedDashboardShell
        homeHref="/portal"
        homeLabel="Sitio público"
        title="Mi portal"
        items={[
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
        ]}
        labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú del portal' }}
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
    </Suspense>
  );
}
