import type * as React from 'react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { getBrand } from '@/lib/server/site';

type ShellProps = React.ComponentProps<typeof DashboardShell>;

/** The panel layout with the platform's name and logo from the administration (ADR-120). */
export async function BrandedDashboardShell(props: Omit<ShellProps, 'brand'>) {
  return <DashboardShell {...props} brand={await getBrand()} />;
}
