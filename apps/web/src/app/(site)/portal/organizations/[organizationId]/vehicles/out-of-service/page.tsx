import type { OrganizationMembershipSummary, OutOfServiceReport } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { RowTile } from '@/components/portal/list-bits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function OutOfServicePage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/vehicles/out-of-service'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Report params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const days = (value: number) =>
  `${value.toLocaleString('es-VE', { maximumFractionDigits: 1 })} ${value === 1 ? 'día' : 'días'}`;

async function Report({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const raw = await searchParams;
  const month =
    typeof raw.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month) ? raw.month : null;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, report] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<OutOfServiceReport>(
      `${base}/vehicles/out-of-service${month ? `?month=${month}` : ''}`,
    ),
  ]);
  const root = `/portal/organizations/${organization.id}/vehicles`;
  const [year, number] = report.month.split('-').map(Number) as [number, number];

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href={root} className="text-sm text-muted-foreground hover:underline">
          ← Vehículos
        </Link>
        <PageTitle>Días sin servicio</PageTitle>
        <p className="text-sm text-muted-foreground">
          Cuántos días estuvo cada unidad averiada o en mantenimiento. Se calcula con el historial
          de estados que anotan los despachadores.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <Input
              type="month"
              name="month"
              defaultValue={report.month}
              className="w-48"
              aria-label="Mes"
            />
            <Button type="submit" variant="outline" size="sm">
              Ver
            </Button>
          </form>
          <CardTitle>
            {MONTHS[number - 1]} de {year}
          </CardTitle>
          {report.vehicles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {report.elapsedDays === 0
                ? 'Ese mes todavía no ha empezado.'
                : 'Ninguna unidad estuvo fuera de servicio este mes.'}
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                En total, {days(report.totalDays)} sin servicio en {days(report.elapsedDays)} del
                mes.
              </p>
              <ul className="flex flex-col divide-y">
                {report.vehicles.map((vehicle) => (
                  <li
                    key={vehicle.vehicleId}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
                  >
                    <RowTile className="h-10 text-sm">{vehicle.plate}</RowTile>
                    <span className="min-w-32 flex-1 text-sm">{vehicle.label ?? ''}</span>
                    <span className="text-sm font-semibold tabular-nums">
                      {days(vehicle.totalDays)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {days(vehicle.breakdownDays)} averiada · {days(vehicle.maintenanceDays)} en
                      mantenimiento · se detuvo{' '}
                      {vehicle.stops === 1 ? '1 vez' : `${vehicle.stops} veces`}
                    </span>
                    <Link
                      href={`${root}/${vehicle.vehicleId}`}
                      className="text-sm text-primary hover:underline"
                    >
                      Ver
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
