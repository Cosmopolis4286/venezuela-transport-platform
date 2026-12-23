import {
  formatPaymentAmount,
  MAX_REPORT_DAYS,
  todayInVenezuela,
  FARE_SUGGESTION_MIN_TRIPS,
  type FareSuggestionReport,
  type ProfitabilityReport,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { DateRangeGuard } from '@/components/form/date-range-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { periodFromQuery } from '@/lib/period';
import { periodShortcuts } from '@/lib/report-charts';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ProfitabilityPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/profitability'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Profitability params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const amounts = (rows: { currency: 'USD' | 'VES'; amount: string }[]) =>
  rows.length ? rows.map((r) => formatPaymentAmount(r.amount, r.currency)).join(' · ') : '—';

async function Profitability({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { from, to } = periodFromQuery(await searchParams);
  const { organization } = await requireOrganizationPermission(organizationId, 'finance.view');
  const base = `/organizations/${encodeURIComponent(organization.id)}`;
  const [report, fares] = await Promise.all([
    apiFetch<ProfitabilityReport>(`${base}/reports/profitability?from=${from}&to=${to}`),
    apiFetch<FareSuggestionReport>(`${base}/reports/fare-suggestions`),
  ]);
  const losses = report.trips.filter((t) => t.atLoss).length;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}/reports`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Reportes
        </Link>
        <PageTitle>Rentabilidad por salida</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que ganó cada salida contra los costos que el conductor decidió compartir con la
          empresa. Si un conductor no comparte sus gastos, esa salida aparece sin costos: no quiere
          decir que no los tuviera.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <form className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Desde
              <Input type="date" name="from" defaultValue={from} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Hasta
              <Input type="date" name="to" defaultValue={to} />
            </label>
            <DateRangeGuard
              fromName="from"
              toName="to"
              message="La fecha final no puede ser anterior a la inicial."
              maxDays={MAX_REPORT_DAYS}
              maxMessage={`El periodo no puede pasar de ${MAX_REPORT_DAYS} días.`}
            />
            <Button type="submit" variant="outline">
              Ver
            </Button>
          </form>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Atajos:</span>
            {periodShortcuts(todayInVenezuela()).map((p) => (
              <Button key={p.label} asChild size="sm" variant="outline">
                <Link href={`?from=${p.from}&to=${p.to}`}>{p.label}</Link>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>
              Salidas ({report.trips.length}){losses ? ` · ${losses} con pérdida` : ''}
            </CardTitle>
            <CardDescription>
              Ganado = lo que quedó para la empresa en el libro, sin comisión y con reembolsos
              restados. No incluye el efectivo que el conductor vendió por su cuenta. Solo se
              calcula el resultado donde hay costos compartidos.
            </CardDescription>
          </div>
          {report.trips.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ninguna salida de estas fechas tiene ganancias ni costos compartidos. Los conductores
              comparten un costo desde su app, en «Mi ganancia».
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {report.trips.map((trip) => (
                <li key={trip.tripId} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{trip.routeName}</span>
                    <span className="text-sm text-muted-foreground">
                      {formatDateTime(trip.departsAt)}
                      {trip.driver
                        ? ` · ${[trip.driver.firstName, trip.driver.lastName].filter(Boolean).join(' ')}`
                        : ''}
                    </span>
                    {trip.atLoss ? <Badge variant="destructive">Con pérdida</Badge> : null}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Ganó {amounts(trip.earned)} · costos compartidos {amounts(trip.sharedCosts)}
                    {trip.net.length ? (
                      <>
                        {' '}
                        · resultado <strong className="text-foreground">{amounts(trip.net)}</strong>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tarifa para cubrir los costos</CardTitle>
            <CardDescription>
              Últimos {fares.days} días. Cuánto cobrar por pasajero para cubrir los costos que los
              conductores compartieron, sin ganancia: es un piso, no un precio. Sale del costo por
              kilómetro de tu empresa, los kilómetros de cada ruta (se escriben en la ruta) y los
              pasajeros que suele llevar. Hacen falta {FARE_SUGGESTION_MIN_TRIPS} salidas con costos
              compartidos; hoy hay {fares.tripsWithCosts}.
            </CardDescription>
          </div>
          {fares.suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay datos para sugerir una tarifa.
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {fares.suggestions.map((s) => (
                <li key={`${s.routeId}-${s.currency}`} className="flex flex-col gap-1 py-3">
                  <span className="font-medium">{s.routeName}</span>
                  <span className="text-sm text-muted-foreground">
                    {s.distanceKm} km · {formatPaymentAmount(s.costPerKm, s.currency)} por km ·{' '}
                    {s.averageSeats} pasajeros por salida → cubrir costos:{' '}
                    <strong className="text-foreground">
                      {formatPaymentAmount(s.breakEvenFare, s.currency)}
                    </strong>{' '}
                    por pasajero
                    {s.currentFare
                      ? ` (hoy cobras ${formatPaymentAmount(s.currentFare, s.currency)} de punta a punta)`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {fares.missing.length ? (
            <p className="text-sm text-muted-foreground">
              Sin sugerencia:{' '}
              {fares.missing
                .map(
                  (m) =>
                    `${m.routeName} (${m.reason === 'no_km' ? 'faltan los kilómetros' : 'sin pasajeros en el periodo'})`,
                )
                .join(' · ')}
              .
            </p>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
