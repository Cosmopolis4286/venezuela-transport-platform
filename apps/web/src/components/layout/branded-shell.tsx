import { Suspense } from 'react';
import type * as React from 'react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { SidebarUser } from '@/components/layout/user-card';
import { PanelFooter } from '@/components/layout/panel-footer';
import { getBrand } from '@/lib/server/site';

type ShellProps = React.ComponentProps<typeof DashboardShell>;

/** The panel layout with the platform's name and logo from the administration (ADR-120). */
export async function BrandedDashboardShell(
  props: Omit<ShellProps, 'brand' | 'footer' | 'sidebarUser'>,
) {
  const brand = await getBrand();
  return (
    <DashboardShell
      {...props}
      brand={brand}
      footer={<PanelFooter brand={brand} />}
      sidebarUser={
        <Suspense fallback={<span className="block h-14" />}>
          <SidebarUser />
        </Suspense>
      }
    />
  );
}
