import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { UserBadge, UserCard } from '@/components/layout/user-card';
import { TermsNotice } from '@/components/portal/terms-notice';

export const metadata: Metadata = {
  title: 'Portal de operadores',
  robots: { index: false, follow: false },
};

/** Signed-in area. proxy.ts redirects visitors without a session; every page re-checks via the API. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    // usePathname (active link) reads the request: the shell renders behind a boundary.
    <Suspense fallback={<div className="flex-1 bg-muted/30" />}>
      <DashboardShell
        homeHref="/portal"
        homeLabel="Sitio público"
        title="Portal de operadores"
        items={[
          {
            href: '/portal',
            label: 'Mis organizaciones',
            icon: 'organizations',
            exact: true,
            alsoFor: ['/portal/organizations'],
          },
          { href: '/portal/account', label: 'Mi cuenta', icon: 'account' },
        ]}
        labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú del portal' }}
        sidebarFooter={
          <Suspense fallback={<p className="text-sm text-muted-foreground">…</p>}>
            <UserCard />
          </Suspense>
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
      </DashboardShell>
    </Suspense>
  );
}
