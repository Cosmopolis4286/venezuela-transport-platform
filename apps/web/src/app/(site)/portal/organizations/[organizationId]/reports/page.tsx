import {
  formatPaymentAmount,
  type OccupancyReport,
  type OrganizationReliability,
  PROBLEM_KIND_LABELS,
  PROBLEM_KINDS,
  type PunctualityReport,
  type Reliability,
  RELIABILITY_LEVEL_LABELS,
  RELIABILITY_MIN_TRIPS,
  RELIABILITY_WINDOW_DAYS,
  ROUTE_DEVIATION_METERS,
  ROUTE_DEVIATION_MINUTES,
  SALE_METHOD_LABELS,
  TRANSPORT_MODE_LABELS,
  type ReferenceTotals,
  type SalesReport,
  MAX_REPORT_DAYS,
  todayInVenezuela,
} from '@vtp/shared-types';
import { Banknote, Wallet } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { DataTable } from '@/components/ui/data-table';
import { PageTitle } from '@/components/layout/page-header';
import { nextPeriod, percentChange, periodFromQuery, previousPeriod } from '@/lib/period';
import {
  bucketFor,
  daysInRange,
  occupancyByBucket,
  periodShortcuts,
  sumByBucket,
} from '@/lib/report-charts';
import { HBars } from '@/components/portal/hbars';
import { PortalStat } from '@/components/layout/portal-stat';
import { TrendChart } from '@/components/charts/trend-chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { DateRangeGuard } from '@/components/form/date-range-guard';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ReportsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/reports'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Reports params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** "10/2026" style label for a YYYY-MM-DD in Venezuelan time. */
const shortDate = (isoDate: string) => formatDate(`${isoDate}T12:00:00-04:00`);

async function Reports({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const query = await searchParams;
  const { from, to } = periodFromQuery(query);
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const range = `from=${from}&to=${to}`;
  // Occupancy needs reports.view; sales, which show money, also finance.view.
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'reports.view',
  );
  const canSales = permissions.includes('finance.view');
  const previous = previousPeriod(from, to);
  const following = nextPeriod(from, to);
  const today = todayInVenezuela();
  const [sales, occupancy, reliability, punctuality, before] = await Promise.all([
    canSales ? apiFetch<SalesReport>(`${base}/reports/sales?${range}`) : null,
    apiFetch<OccupancyReport>(`${base}/reports/occupancy?${range}`),
    apiFetch<OrganizationReliability>(`${base}/reports/reliability`),
    apiFetch<PunctualityReport>(`${base}/reports/punctuality?${range}`),
    // To compare with the period before; if the API refuses a range that old, just no comparison.
    canSales
      ? apiFetch<SalesReport>(
          `${base}/reports/sales?from=${previous.from}&to=${previous.to}`,
        ).catch(() => null)
      : null,
  ]);
  // Sales of the first currency as bars: per day for a month or less, then per week or month.
  const bucket = bucketFor(daysInRange(from, to));
  const bucketName = { day: 'día', week: 'semana', month: 'mes' }[bucket];
  const chartCurrency = sales?.totals[0]?.currency;
  const salesChart =
    chartCurrency && sales && sales.byDay.some((d) => d.currency === chartCurrency)
      ? {
          points: sumByBucket(
            sales.byDay
              .filter((d) => d.currency === chartCurrency)
              .map((d) => ({ date: d.date, value: Number(d.gross) })),
            from,
            to,
            bucket,
          ),
          format: (value: number) => formatPaymentAmount(value.toFixed(2), chartCurrency),
        }
      : null;
  const occupancyChart = occupancy.departures.length
    ? occupancyByBucket(occupancy.departures, from, to, bucket)
    : null;
  const salesByRoute = chartCurrency
    ? (sales?.byRoute ?? []).filter((r) => r.currency === chartCurrency)
    : [];
  /** «▲ 12 % frente a los 30 días anteriores · », or nothing without a base to compare. */
  const trend = (currency: string, earned: string) => {
    const prior = before?.totals.find((t) => t.currency === currency);
    const change = prior ? percentChange(Number(earned), Number(prior.earned)) : null;
    return change === null
      ? ''
      : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)} % frente a los ${previous.days} días anteriores · `;
  };
  const exportHref = (kind: string) =>
    `/portal/organizations/${organization.id}/reports/export?kind=${kind}&${range}`;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Reportes</PageTitle>
        <p className="text-sm text-muted-foreground">
          Días de Venezuela, ambos incluidos (hasta un año). Las ventas cuentan el día en que se
          pagó o se canceló cada reserva; la ocupación, el día de cada salida.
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
          <nav aria-label="Periodo" className="flex flex-wrap items-center gap-2 text-sm">
            <Button asChild size="sm" variant="outline">
              <Link href={`?from=${previous.from}&to=${previous.to}`}>
                ‹ {previous.days} días antes
              </Link>
            </Button>
            {following.from <= today ? (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`?from=${following.from}&to=${following.to > today ? today : following.to}`}
                >
                  {following.days} días después ›
                </Link>
              </Button>
            ) : null}
          </nav>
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
        <CardContent className="flex flex-col gap-3 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Cumplimiento que ve el público</CardTitle>
            <CardDescription>
              Últimos {RELIABILITY_WINDOW_DAYS} días: salidas con pasajeros que salieron o
              abordaron. Se muestra desde {RELIABILITY_MIN_TRIPS} salidas. Marca la salida y el
              abordaje de cada viaje para que cuente.
            </CardDescription>
          </div>
          <ReliabilityLine name="Toda la empresa" reliability={reliability.overall} />
          {reliability.routes.map((r) => (
            <ReliabilityLine key={r.routeId} name={r.routeName} reliability={r.reliability} />
          ))}
        </CardContent>
      </Card>

      {sales ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Ventas</CardTitle>
                <CardDescription>
                  Reservas pagadas menos cancelaciones, en la moneda de la tarifa.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <a href={exportHref('sales')}>Descargar CSV</a>
              </Button>
            </div>
            {sales.totals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hubo ventas en estas fechas.</p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {sales.totals.map((t) => (
                    <PortalStat
                      key={t.currency}
                      icon={Banknote}
                      tint="green"
                      label={`Para la empresa (${t.currency})`}
                      value={formatPaymentAmount(t.earned, t.currency)}
                      note={`${trend(t.currency, t.earned)}${t.bookings} reservas · ${t.seats} puestos${
                        t.packSeats ? ` (${t.packSeats} con paquete de viajes)` : ''
                      } · vendido ${formatPaymentAmount(t.gross, t.currency)} · comisión ${formatPaymentAmount(t.commission, t.currency)}${
                        t.cancellations
                          ? ` · ${t.cancellations} canceladas (${formatPaymentAmount(t.refunded, t.currency)} devueltos)`
                          : ''
                      }`}
                    />
                  ))}
                </div>
                <ReferenceNote reference={sales.reference} />
                {chartCurrency &&
                sales.byMethod.filter((m) => m.currency === chartCurrency).length > 1 ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground">
                      Vendido por medio de pago ({chartCurrency})
                    </p>
                    <HBars
                      label="Vendido por medio de pago"
                      rows={sales.byMethod
                        .filter((m) => m.currency === chartCurrency)
                        .sort((x, y) => Number(y.gross) - Number(x.gross))
                        .map((m) => ({
                          name: m.method ? SALE_METHOD_LABELS[m.method] : 'Sin dato',
                          value: Number(m.gross),
                          text: formatPaymentAmount(m.gross, m.currency),
                        }))}
                    />
                  </div>
                ) : null}
                {sales.byMethod.length ? (
                  <Table
                    head={['Medio de pago', 'Moneda', 'Operaciones', 'Vendido']}
                    rows={sales.byMethod.map((m) => [
                      m.method ? SALE_METHOD_LABELS[m.method] : 'Sin dato (ventas anteriores)',
                      m.currency,
                      m.count,
                      formatPaymentAmount(m.gross, m.currency),
                    ])}
                  />
                ) : null}
                {salesChart ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground">
                      Vendido por {bucketName} ({chartCurrency})
                    </p>
                    <TrendChart
                      points={salesChart.points}
                      format={salesChart.format}
                      label={`Vendido por ${bucketName}`}
                    />
                  </div>
                ) : null}
                {salesByRoute.length > 1 ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground">
                      Vendido por ruta ({chartCurrency})
                    </p>
                    <HBars
                      label="Vendido por ruta"
                      rows={[...salesByRoute]
                        .sort((x, y) => Number(y.gross) - Number(x.gross))
                        .map((r) => ({
                          name: r.route.name,
                          value: Number(r.gross),
                          text: formatPaymentAmount(r.gross, r.currency),
                        }))}
                    />
                  </div>
                ) : null}
                <Table
                  head={['Ruta', 'Reservas', 'Puestos', 'Vendido', 'Para la empresa', 'Canceladas']}
                  rows={sales.byRoute.map((r) => [
                    r.route.name,
                    r.bookings,
                    r.seats,
                    formatPaymentAmount(r.gross, r.currency),
                    formatPaymentAmount(r.earned, r.currency),
                    r.cancellations,
                  ])}
                />
                <Table
                  head={['Día', 'Puestos', 'Vendido', 'Para la empresa']}
                  rows={sales.byDay.map((d) => [
                    shortDate(d.date),
                    d.seats,
                    formatPaymentAmount(d.gross, d.currency),
                    formatPaymentAmount(d.earned, d.currency),
                  ])}
                />
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {sales && sales.rideCash.totals.length ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Carreras de la plataforma pagadas en efectivo</CardTitle>
              <CardDescription>
                Carreras que los pasajeros pidieron por la plataforma y pagaron en efectivo al
                conductor. El dinero no pasa por la plataforma. Las carreras que el conductor hace
                por su cuenta no aparecen aquí: solo las ve él en su reporte.
              </CardDescription>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {sales.rideCash.totals.map((t) => (
                <PortalStat
                  key={`${t.currency}-${t.mode}`}
                  icon={Wallet}
                  tint="amber"
                  label={`${TRANSPORT_MODE_LABELS[t.mode]} (${t.currency})`}
                  value={formatPaymentAmount(t.amount, t.currency)}
                  note={`${t.rides} carreras · ${t.passengers} pasajeros`}
                />
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              En total equivale a {formatPaymentAmount(sales.rideCash.reference.usd, 'USD')} o{' '}
              {formatPaymentAmount(sales.rideCash.reference.ves, 'VES')}, a la tasa BCV del día de
              cada carrera
              {sales.rideCash.reference.unvalued
                ? ` (${sales.rideCash.reference.unvalued} sin tasa registrada no se incluyen)`
                : ''}
              .
            </p>
          </CardContent>
        </Card>
      ) : null}

      {sales && sales.cash.totals.length ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Efectivo cobrado por los conductores</CardTitle>
              <CardDescription>
                Pasajeros que pagaron en efectivo y que los conductores anotaron en la app. Es
                dinero que no pasa por la plataforma: no lleva comisión ni entra en la liquidación.
              </CardDescription>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {sales.cash.totals.map((t) => (
                <PortalStat
                  key={t.currency}
                  icon={Wallet}
                  tint="amber"
                  label={`Efectivo (${t.currency})`}
                  value={formatPaymentAmount(t.amount, t.currency)}
                  note={`${t.passengers} pasajeros`}
                />
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              En total equivale a {formatPaymentAmount(sales.cash.reference.usd, 'USD')} o{' '}
              {formatPaymentAmount(sales.cash.reference.ves, 'VES')}, a la tasa BCV del día de cada
              venta
              {sales.cash.reference.unvalued
                ? ` (${sales.cash.reference.unvalued} sin tasa registrada no se incluyen)`
                : ''}
              .
            </p>
            <Table
              head={['Ruta', 'Pasajeros', 'Efectivo']}
              rows={sales.cash.byRoute.map((r) => [
                r.route.name,
                r.passengers,
                formatPaymentAmount(r.amount, r.currency),
              ])}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Puntualidad</CardTitle>
              <CardDescription>
                Hora de salida y de llegada a cada parada contra el horario, según lo que marcan los
                conductores («Salí», «Llegué»). Es puntual con hasta {punctuality.toleranceMinutes}{' '}
                minutos de retraso. Solo cuenta lo que se marcó: una parada sin marcas no cuenta
                como retraso.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <a href={exportHref('punctuality')}>Descargar CSV</a>
            </Button>
          </div>
          {punctuality.routes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ningún conductor marcó salidas en estas fechas.
            </p>
          ) : (
            <>
              <Table
                head={['Ruta', 'Salidas', 'Puntuales', 'Retraso promedio', 'Peor retraso']}
                rows={punctuality.routes.map((r) => [
                  r.route.name,
                  r.departures,
                  `${Math.round((r.onTime / r.departures) * 100)} %`,
                  delayLabel(r.avgDelayMinutes),
                  delayLabel(r.worstDelayMinutes),
                ])}
              />
              {punctuality.routes
                .filter((r) => r.stops.length > 0)
                .map((r) => (
                  <details key={r.route.id} className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Paradas de {r.route.name}
                    </summary>
                    <div className="pt-3">
                      <Table
                        head={['Parada', 'Marcas', 'Puntuales', 'Retraso promedio', 'Peor retraso']}
                        rows={r.stops.map((stop) => [
                          stop.stop.name,
                          stop.measured,
                          `${Math.round((stop.onTime / stop.measured) * 100)} %`,
                          delayLabel(stop.avgDelayMinutes),
                          delayLabel(stop.worstDelayMinutes),
                        ])}
                      />
                    </div>
                  </details>
                ))}
            </>
          )}
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="text-sm font-medium">Reportes de los pasajeros</p>
            {punctuality.complaints.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Ningún pasajero reportó problemas en las salidas de estas fechas.
              </p>
            ) : (
              <Table
                head={[
                  'Ruta',
                  'Reportes',
                  ...PROBLEM_KINDS.map((kind) => PROBLEM_KIND_LABELS[kind]),
                ]}
                rows={punctuality.complaints.map((c) => [
                  c.route.name,
                  c.total,
                  ...PROBLEM_KINDS.map((kind) => c.byKind[kind]),
                ])}
              />
            )}
          </div>
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="text-sm font-medium">Posibles desvíos de ruta</p>
            <p className="text-xs text-muted-foreground">
              Carros que se alejaron más de {ROUTE_DEVIATION_METERS / 1000} km de la línea entre las
              paradas durante {ROUTE_DEVIATION_MINUTES} minutos o más. Solo se mide en viajes donde
              el conductor comparte su ubicación (mapa en vivo) y la ruta tiene la ubicación de
              todas sus paradas. Es orientativo: el camino real puede ser más largo que la línea
              recta entre paradas.
            </p>
            {punctuality.deviations.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No se detectaron desvíos en las salidas de estas fechas.
              </p>
            ) : (
              <Table
                head={['Ruta', 'Viajes con desvío', 'Veces', 'Mayor distancia']}
                rows={punctuality.deviations.map((d) => [
                  d.route.name,
                  d.trips,
                  d.episodes,
                  `${(d.worstMeters / 1000).toFixed(1)} km`,
                ])}
              />
            )}
          </div>
        </CardContent>
      </Card>

      {occupancy ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Ocupación</CardTitle>
                <CardDescription>
                  Puestos vendidos y abordados de cada salida con reservas en la plataforma. No
                  incluye a los pasajeros que pagaron en efectivo al conductor ni las salidas
                  canceladas.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <a href={exportHref('occupancy')}>Descargar CSV</a>
              </Button>
            </div>
            {occupancy.departures.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No hubo salidas con reservas en estas fechas.
              </p>
            ) : (
              <>
                {occupancyChart ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground">
                      Ocupación por {bucketName} (puestos vendidos sobre ofrecidos)
                    </p>
                    <TrendChart
                      points={occupancyChart}
                      max={100}
                      format={(value) => `${value} %`}
                      label={`Ocupación por ${bucketName}`}
                    />
                  </div>
                ) : null}
                <HBars
                  label="Ocupación por ruta"
                  max={100}
                  rows={occupancy.byRoute.map((r) => ({
                    name: r.route.name,
                    value: r.occupancy,
                    text: `${r.occupancy} %`,
                  }))}
                />
                <Table
                  head={['Ruta', 'Salidas', 'Capacidad', 'Vendidos', 'Abordaron', 'Ocupación']}
                  rows={occupancy.byRoute.map((r) => [
                    r.route.name,
                    r.departures,
                    r.capacity,
                    r.soldSeats,
                    r.boardedSeats,
                    `${r.occupancy} %`,
                  ])}
                />
                <Table
                  head={['Salida', 'Ruta', 'Capacidad', 'Vendidos', 'Abordaron', 'Ocupación']}
                  rows={occupancy.departures.map((d) => [
                    `${shortDate(d.serviceDate)} ${d.departsAt.slice(11, 16)}`,
                    d.route.name,
                    d.capacity,
                    d.soldSeats,
                    d.boardedSeats,
                    `${d.occupancy} %`,
                  ])}
                />
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

/** "+12 min" late, "-3 min" early, "a tiempo" when on the dot. */
const delayLabel = (minutes: number) =>
  minutes === 0 ? 'a tiempo' : `${minutes > 0 ? '+' : ''}${minutes} min`;

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <DataTable
      caption={head.join(', ')}
      rows={rows.map((cells, index) => ({ index, cells }))}
      rowKey={(row) => String(row.index)}
      columns={head.map((title, i) => ({
        key: `${i}:${title}`,
        header: title,
        align: i ? ('right' as const) : ('left' as const),
        primary: i === 0,
        cell: (row: { cells: (string | number)[] }) => row.cells[i],
      }))}
    />
  );
}

function ReliabilityLine({ name, reliability }: { name: string; reliability: Reliability }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{name}</span>
      {reliability.level && reliability.rate !== null ? (
        <Badge
          variant={
            reliability.level === 'high'
              ? 'success'
              : reliability.level === 'medium'
                ? 'warning'
                : 'destructive'
          }
        >
          {RELIABILITY_LEVEL_LABELS[reliability.level]} · {reliability.rate}% (
          {reliability.completed} de {reliability.trips}
          {reliability.missed > 0 ? `, ${reliability.missed} sin salir` : ''})
        </Badge>
      ) : (
        <span className="text-muted-foreground">
          {reliability.trips} salidas: aún sin suficientes datos
        </span>
      )}
    </div>
  );
}

/** All currencies in one: dollars and bolívares at each sale's frozen BCV rate (ADR-194). */
function ReferenceNote({ reference }: { reference: ReferenceTotals }) {
  return (
    <p className="text-sm text-muted-foreground">
      Todo junto equivale a vendido {formatPaymentAmount(reference.usd.gross, 'USD')} (
      {formatPaymentAmount(reference.ves.gross, 'VES')}) y para la empresa{' '}
      {formatPaymentAmount(reference.usd.earned, 'USD')} (
      {formatPaymentAmount(reference.ves.earned, 'VES')}), cada venta a la tasa BCV del día en que
      se registró
      {reference.unvalued
        ? `; ${reference.unvalued} movimientos sin tasa registrada no se incluyen`
        : ''}
      .
    </p>
  );
}
