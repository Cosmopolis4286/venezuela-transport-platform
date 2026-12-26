import {
  formatPaymentAmount,
  MAX_REPORT_DAYS,
  todayInVenezuela,
  FARE_SUGGESTION_MIN_TRIPS,
  type FareSuggestionReport,
  type ProfitabilityReport,
  type UnitProfitabilityReport,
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
import { fareBelowBreakEven, filterTrips, totals, type TripView } from '@/lib/profitability';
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
  const query = await searchParams;
  const { from, to } = periodFromQuery(query);
  const view: TripView = query.show === 'loss' || query.show === 'costs' ? query.show : 'all';
  const { organization } = await requireOrganizationPermission(organizationId, 'finance.view');
  const base = `/organizations/${encodeURIComponent(organization.id)}`;
  const [report, units, fares] = await Promise.all([
    apiFetch<ProfitabilityReport>(`${base}/reports/profitability?from=${from}&to=${to}`),
    apiFetch<UnitProfitabilityReport>(`${base}/reports/unit-profitability?from=${from}&to=${to}`),
    apiFetch<FareSuggestionReport>(`${base}/reports/fare-suggestions`),
  ]);
  const sum = totals(report.trips);
  const losses = sum.atLoss;
  const shown = filterTrips(report.trips, view);
  const money = (rows: { currency: 'USD' | 'VES'; amount: string }[]) => {
    const [first, ...rest] = rows;
    return {
      value: first ? formatPaymentAmount(first.amount, first.currency) : '—',
      note: rest.length ? `y ${amounts(rest)}` : undefined,
    };
  };
  const earnedStat = money(sum.earned);
  const costsStat = money(sum.sharedCosts);
  const netStat = money(sum.net);
  const viewHref = (value: TripView) =>
    `?from=${from}&to=${to}${value === 'all' ? '' : `&show=${value}`}`;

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

      <dl
        aria-label="Resumen del periodo"
        className="grid gap-4 rounded-lg border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <dt className="text-sm text-muted-foreground">Ganado</dt>
          <dd className="text-xl font-semibold tabular-nums">{earnedStat.value}</dd>
          <dd className="text-xs text-muted-foreground">
            {earnedStat.note ?? `en ${sum.trips} ${sum.trips === 1 ? 'salida' : 'salidas'}`}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Costos compartidos</dt>
          <dd className="text-xl font-semibold tabular-nums">{costsStat.value}</dd>
          <dd className="text-xs text-muted-foreground">
            {costsStat.note ?? `de ${sum.withCosts} ${sum.withCosts === 1 ? 'salida' : 'salidas'}`}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Resultado</dt>
          <dd className="text-xl font-semibold tabular-nums">{netStat.value}</dd>
          <dd className="text-xs text-muted-foreground">
            {netStat.note ?? 'solo donde hay costos compartidos'}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Con pérdida</dt>
          <dd
            className={'text-xl font-semibold tabular-nums ' + (losses ? 'text-destructive' : '')}
          >
            {losses}
          </dd>
        </div>
      </dl>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>
              Salidas ({shown.length}){losses ? ` · ${losses} con pérdida` : ''}
            </CardTitle>
            <CardDescription>
              Ganado = lo que quedó para la empresa en el libro, sin comisión y con reembolsos
              restados. No incluye el efectivo que el conductor vendió por su cuenta. Solo se
              calcula el resultado donde hay costos compartidos.
            </CardDescription>
          </div>
          <nav aria-label="Qué salidas ver" className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', `Todas (${sum.trips})`],
                ['costs', `Con costos compartidos (${sum.withCosts})`],
                ['loss', `Con pérdida (${losses})`],
              ] as const
            ).map(([value, label]) => (
              <Link
                key={value}
                href={viewHref(value)}
                aria-current={view === value ? 'true' : undefined}
                className={
                  'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                  (view === value ? 'border-primary bg-primary/10 font-medium' : '')
                }
              >
                {label}
              </Link>
            ))}
          </nav>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {report.trips.length === 0
                ? 'Ninguna salida de estas fechas tiene ganancias ni costos compartidos. Los conductores comparten un costo desde su app, en «Mi ganancia».'
                : 'Ninguna salida cumple este filtro en estas fechas.'}
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {shown.map((trip) => (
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
            <CardTitle>
              Por unidad ({units.units.length})
              {units.units.some((u) => u.atLoss)
                ? ` · ${units.units.filter((u) => u.atLoss).length} con pérdida`
                : ''}
            </CardTitle>
            <CardDescription>
              Lo que ganó cada vehículo contra los gastos que la empresa anotó en su ficha y los que
              sus conductores compartieron. Solo cuenta las salidas que corrieron con esa unidad
              asignada. Si un gasto de la empresa es el mismo que compartió un conductor, enlázalo
              en la ficha del vehículo y se cuenta una sola vez. El resultado solo sale donde hay
              gastos en la misma moneda que ganó.
            </CardDescription>
            {units.possibleDuplicates > 0 ? (
              <p className="rounded-md border border-amber-500/50 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/20">
                {units.possibleDuplicates === 1
                  ? '1 gasto de la empresa parece repetir uno que compartió un conductor'
                  : `${units.possibleDuplicates} gastos de la empresa parecen repetir uno que compartió un conductor`}
                : se están restando dos veces. Abre la unidad marcada y enlázalos si es el mismo
                dinero.
              </p>
            ) : null}
          </div>
          {units.units.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ninguna unidad tiene ganancias ni gastos en estas fechas. Anota los gastos en la ficha
              de cada vehículo, en «Vehículos».
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {units.units.map((unit) => (
                <li key={unit.vehicleId} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/portal/organizations/${organization.id}/vehicles/${unit.vehicleId}`}
                      className="font-medium hover:underline"
                    >
                      {unit.plate}
                      {unit.label ? ` · ${unit.label}` : ''}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {unit.trips} {unit.trips === 1 ? 'salida' : 'salidas'}
                    </span>
                    {unit.atLoss ? <Badge variant="destructive">Con pérdida</Badge> : null}
                    {unit.possibleDuplicates > 0 ? (
                      <Badge variant="warning">
                        {unit.possibleDuplicates === 1
                          ? '1 posible duplicado'
                          : `${unit.possibleDuplicates} posibles duplicados`}
                      </Badge>
                    ) : null}
                    {unit.linkedExpenses > 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {unit.linkedExpenses === 1
                          ? '1 gasto enlazado'
                          : `${unit.linkedExpenses} gastos enlazados`}{' '}
                        (contado una vez)
                      </span>
                    ) : null}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Ganó {amounts(unit.earned)} · gastos de la empresa {amounts(unit.companyCosts)}{' '}
                    · compartidos por conductores {amounts(unit.sharedCosts)}
                    {unit.net.length ? (
                      <>
                        {' '}
                        · resultado <strong className="text-foreground">{amounts(unit.net)}</strong>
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
                  {fareBelowBreakEven(s) ? (
                    <Badge variant="warning" className="self-start">
                      Tu tarifa de hoy no cubre los costos
                    </Badge>
                  ) : null}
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
