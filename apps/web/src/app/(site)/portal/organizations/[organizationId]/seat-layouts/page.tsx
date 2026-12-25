import type { SeatLayout } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

/** A thumbnail of the lower deck: filled squares are seats, gaps are the aisle. */
function SeatMini({ layout }: { layout: SeatLayout }) {
  const seats = new Set(
    layout.seats.filter((s) => s.deck === 0).map((s) => `${s.row}:${s.column}`),
  );
  return (
    <div
      aria-hidden
      className="grid shrink-0 gap-px rounded-md border bg-muted/40 p-1.5"
      style={{ gridTemplateColumns: `repeat(${layout.columns}, 0.5rem)` }}
    >
      {Array.from({ length: layout.rows * layout.columns }, (_, i) => {
        const row = Math.floor(i / layout.columns);
        const column = i % layout.columns;
        return (
          <span
            key={i}
            className={
              'size-2 rounded-[2px] ' + (seats.has(`${row}:${column}`) ? 'bg-primary/70' : '')
            }
          />
        );
      })}
    </div>
  );
}

export default function SeatLayoutsPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/seat-layouts'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(organizationId);
  return (
    <>
      <PageTitle>Mapas de puestos</PageTitle>
      <SeatLayouts
        organizationId={organization.id}
        canManage={permissions.includes('fleet.manage')}
      />
    </>
  );
}

async function SeatLayouts({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const layouts = await apiFetch<SeatLayout[]>(`/organizations/${organizationId}/seat-layouts`);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Mapas de puestos ({layouts.length})</CardTitle>
            <CardDescription>
              La distribución de cada tipo de unidad, para que los pasajeros elijan su puesto.
            </CardDescription>
          </div>
          {canManage ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/portal/organizations/${organizationId}/seat-layouts/new`}>
                Nuevo mapa
              </Link>
            </Button>
          ) : null}
        </div>
        {layouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aún no hay mapas de puestos.
            {canManage
              ? ' Crea uno con «Nuevo mapa» (hay plantillas) y luego asígnalo a tus vehículos.'
              : ''}
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {layouts.map((layout) => (
              <li key={layout.id} className="flex flex-wrap items-center gap-4 py-3">
                <SeatMini layout={layout} />
                <div className="flex min-w-40 flex-1 flex-col gap-0.5">
                  <Link
                    href={`/portal/organizations/${organizationId}/seat-layouts/${layout.id}`}
                    className="font-medium hover:underline"
                  >
                    {layout.name}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {layout.capacity} puestos
                    {layout.decks === 2 ? ' · dos pisos (se ve el de abajo)' : ''}
                  </span>
                </div>
                <span className="text-sm text-muted-foreground">
                  {layout.scheduleCount === 0
                    ? 'Sin usar: se puede eliminar'
                    : `En uso en ${layout.scheduleCount} ${layout.scheduleCount === 1 ? 'horario' : 'horarios'}`}
                </span>
                <Link
                  href={`/portal/organizations/${organizationId}/seat-layouts/${layout.id}`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {canManage ? 'Editar' : 'Ver'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
