import type { AdminDestinationRow } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Destinos' };

/** Cities with a terminal; the platform can write a summary and a description for each. */
export default async function DestinationsAdminPage() {
  await requirePlatformPermission('site.manage');
  const rows = await apiFetch<AdminDestinationRow[]>('/admin/destinations');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Destinos</h1>
        <p className="text-sm text-muted-foreground">
          Las ciudades salen solas de las terminales activas. Aquí escribes el resumen y la
          descripción que aparecen en la página de cada destino.
        </p>
      </div>
      {rows.length === 0 ? <p className="text-muted-foreground">No hay ciudades todavía.</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <Link key={row.city} href={`/admin/destinations/${row.stopId}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex items-center justify-between gap-3 p-4 text-sm">
                <span>
                  <span className="font-medium">{row.city}</span>{' '}
                  <span className="text-muted-foreground">{row.state}</span>
                </span>
                <Badge variant={row.hasProfile ? 'default' : 'secondary'}>
                  {row.hasProfile ? 'Con texto' : 'Sin texto'}
                </Badge>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
