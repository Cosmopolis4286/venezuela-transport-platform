import {
  formatPaymentAmount,
  todayInVenezuela,
  type PlatformMetrics,
  SALE_METHOD_LABELS,
  MAX_REPORT_DAYS,
} from '@vtp/shared-types';
import { connection } from 'next/server';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { percentChange, periodFromQuery, previousPeriod } from '@/lib/period';
import { Banknote, ChartColumn, Ticket, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { DateRangeGuard } from '@/components/form/date-range-guard';
import { Input } from '@/components/ui/input';
import { HBars } from '@/components/portal/hbars';
import { SegmentedBar } from '@/components/charts/segmented-bar';
import { TrendChart } from '@/components/charts/trend-chart';
import { bucketFor, daysInRange, periodShortcuts, sumByBucket } from '@/lib/report-charts';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { LoadingBlock } from '@/components/ui/loading-block';

/** The icon of a metric tile, by what its label talks about. */
const METHOD_TONES = ['primary', 'teal', 'warning', 'destructive'] as const;

function tileLook(label: string): { icon: LucideIcon; tint: 'blue' | 'teal' | 'green' | 'amber' } {
  const l = label.toLowerCase();
  if (/problema|reportad|sin responder/.test(l)) return { icon: TriangleAlert, tint: 'amber' };
  if (/usuario|conductor|cuenta|organizaci/.test(l)) return { icon: Users, tint: 'teal' };
  if (/venta|pago|comisi|cobr|dinero|usd|bs|fiscal|ingreso/.test(l))
    return { icon: Banknote, tint: 'green' };
  if (/reserva|boleto|puesto|viaje|salida/.test(l)) return { icon: Ticket, tint: 'blue' };
  return { icon: ChartColumn, tint: 'blue' };
}

export default function AdminMetricsPage({ searchParams }: PageProps<'/admin/metrics'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Metrics searchParams={searchParams} />
    </Suspense>
  );
}

async function Metrics({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('metrics.view');
  // Today's date and the comparison fetch below are per request, and a failed comparison is
  // swallowed: say so first, or the prerender would take that for an error to hide.
  await connection();
  const query = await searchParams;
  const { from, to } = periodFromQuery(query);
  const prior = previousPeriod(from, to);
  // The period before, of the same length, to say how the figures moved. If it fails the page
  // still shows the current period.
  const [m, before] = await Promise.all([
    apiFetch<PlatformMetrics>(`/admin/metrics?from=${from}&to=${to}`),
    apiFetch<PlatformMetrics>(`/admin/metrics?from=${prior.from}&to=${prior.to}`).catch(() => null),
  ]);
  const versus = (now: number, then: number | undefined) => {
    const change = then === undefined ? null : percentChange(now, then);
    if (change === null) return undefined;
    return change === 0
      ? 'Igual que el periodo anterior'
      : `${change > 0 ? '+' : '−'}${Math.abs(change)} % frente al periodo anterior`;
  };

  const bucket = bucketFor(daysInRange(from, to));
  const bucketName = { day: 'día', week: 'semana', month: 'mes' }[bucket];
  const currency = m.sales[0]?.currency;
  const commissionBars = currency
    ? sumByBucket(
        m.salesByDay
          .filter((d) => d.currency === currency)
          .map((d) => ({ date: d.date, value: Number(d.commission) })),
        from,
        to,
        bucket,
      )
    : [];
  const signupBars = sumByBucket(
    m.activityByDay.map((d) => ({ date: d.date, value: d.newUsers })),
    from,
    to,
    bucket,
  );
  const rideBars = sumByBucket(
    m.activityByDay.map((d) => ({ date: d.date, value: d.taxiRides })),
    from,
    to,
    bucket,
  );
  const operators = currency ? m.salesByOrganization.filter((o) => o.currency === currency) : [];

  const tile = (label: string, value: string | number, detail?: string, href?: string) => {
    const { icon, tint } = tileLook(label);
    return (
      <PortalStat
        key={label}
        icon={icon}
        tint={tint}
        label={label}
        value={value}
        note={detail}
        href={href}
      />
    );
  };
  const today = todayInVenezuela();
  // The tile's line: one figure per day of the period (days with no movement count as zero).
  const daily = (series: { date: string; value: number }[]) => {
    const byDate = new Map(series.map((d) => [d.date, d.value]));
    const days = daysInRange(from, to);
    if (days < 2 || days > 92) return undefined;
    return Array.from(
      { length: days },
      (_, i) =>
        byDate.get(
          new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
        ) ?? 0,
    );
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Métricas de la plataforma</PageTitle>
        <p className="text-sm text-muted-foreground">
          Días de Venezuela, ambos incluidos. Las variaciones comparan con los {prior.days} días
          anteriores ({prior.from} a {prior.to}).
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
            {periodShortcuts(today).map((p) => (
              <Button
                key={p.label}
                asChild
                size="sm"
                variant={p.from === from && p.to === to ? 'default' : 'outline'}
              >
                <Link
                  href={`?from=${p.from}&to=${p.to}`}
                  aria-current={p.from === from && p.to === to ? 'page' : undefined}
                >
                  {p.label}
                </Link>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <PortalStats>
        <PortalStat
          label="Vendido (equivale a US$)"
          value={formatPaymentAmount(m.reference.usd.gross, 'USD')}
          note={versus(
            Number(m.reference.usd.gross),
            before ? Number(before.reference.usd.gross) : undefined,
          )}
        />
        <PortalStat
          label="Comisión (equivale a US$)"
          value={formatPaymentAmount(m.reference.usd.commission, 'USD')}
          note={versus(
            Number(m.reference.usd.commission),
            before ? Number(before.reference.usd.commission) : undefined,
          )}
        />
        <PortalStat
          label="Usuarios nuevos"
          value={m.newUsers}
          note={versus(m.newUsers, before?.newUsers)}
          href="/admin/accounts"
          trend={daily(m.activityByDay.map((d) => ({ date: d.date, value: d.newUsers })))}
        />
        <PortalStat
          label="Taxis y motos pedidos"
          value={m.taxiRides.requested}
          note={versus(m.taxiRides.requested, before?.taxiRides.requested)}
          href="/admin/taxi"
          trend={daily(m.activityByDay.map((d) => ({ date: d.date, value: d.taxiRides })))}
        />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Ventas de boletos</CardTitle>
            <CardDescription>
              Pagadas menos cancelaciones, en la moneda de la tarifa.
            </CardDescription>
          </div>
          {m.sales.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hubo ventas en estas fechas.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {m.sales.map((s) =>
                tile(
                  `Comisión de la plataforma (${s.currency})`,
                  formatPaymentAmount(s.commission, s.currency),
                  `Vendido ${formatPaymentAmount(s.gross, s.currency)} · ${s.bookings} reservas · ${s.seats} puestos · ${s.cancellations} canceladas`,
                ),
              )}
            </div>
          )}
          {m.sales.length ? (
            <p className="text-sm text-muted-foreground">
              Todo junto equivale a vendido {formatPaymentAmount(m.reference.usd.gross, 'USD')} (
              {formatPaymentAmount(m.reference.ves.gross, 'VES')}) y comisión{' '}
              {formatPaymentAmount(m.reference.usd.commission, 'USD')} (
              {formatPaymentAmount(m.reference.ves.commission, 'VES')}), cada venta a la tasa BCV
              del día en que se registró
              {m.reference.unvalued
                ? `; ${m.reference.unvalued} movimientos sin tasa registrada no se incluyen`
                : ''}
              .
            </p>
          ) : null}
          {m.byMethod.length ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Cómo pagaron (por número de ventas)</p>
              <SegmentedBar
                label="Ventas por medio de pago"
                parts={m.byMethod.map((x, i) => ({
                  name: x.method ? SALE_METHOD_LABELS[x.method] : 'Sin dato (anteriores)',
                  value: x.count,
                  text: `${x.count} · ${formatPaymentAmount(x.gross, x.currency)}`,
                  tone: x.method ? METHOD_TONES[i % METHOD_TONES.length]! : 'muted',
                }))}
              />
            </div>
          ) : null}
          {m.rideCash.totals.length ? (
            <p className="text-sm text-muted-foreground">
              Carreras de taxi y moto pagadas en efectivo al conductor:{' '}
              {m.rideCash.totals
                .map((t) => `${t.rides} · ${formatPaymentAmount(t.amount, t.currency)}`)
                .join(' · ')}{' '}
              (equivale a {formatPaymentAmount(m.rideCash.reference.usd, 'USD')} /{' '}
              {formatPaymentAmount(m.rideCash.reference.ves, 'VES')}).
            </p>
          ) : null}
          {currency && commissionBars.some((b) => b.value > 0) ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Comisión de la plataforma por {bucketName} ({currency})
              </p>
              <TrendChart
                points={commissionBars}
                format={(value) => formatPaymentAmount(value.toFixed(2), currency)}
                label={`Comisión por ${bucketName}`}
              />
            </div>
          ) : null}
          {operators.length > 1 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Empresas que más vendieron ({currency})
              </p>
              <HBars
                label="Ventas por empresa"
                rows={operators.map((o) => ({
                  name: o.organization.name,
                  value: Number(o.gross),
                  text: formatPaymentAmount(o.gross, o.currency),
                }))}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {Object.values(m.tripPacks).some((list) => list.length) ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Paquetes de viajes</CardTitle>
              <CardDescription>
                Los vende la plataforma; por cada viaje usado le paga a la empresa su tarifa del
                tramo. Los viajes vendidos sin usar son servicio que la plataforma todavía debe.
              </CardDescription>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {m.tripPacks.sold.map((s) =>
                tile(
                  `Paquetes vendidos (${s.currency})`,
                  formatPaymentAmount(s.amount, s.currency),
                  `${s.packs} paquetes · ${s.trips} viajes`,
                ),
              )}
              {m.tripPacks.used.map((u) =>
                tile(
                  `Viajes usados (tarifas en ${u.currency})`,
                  u.trips,
                  `Tarifas de las empresas: ${formatPaymentAmount(u.fares, u.currency)}`,
                ),
              )}
              {m.tripPacks.outstanding.map((o) =>
                tile(
                  `Viajes por usar hoy (${o.currency})`,
                  o.trips,
                  `Valen ${formatPaymentAmount(o.value, o.currency)} al precio de cada paquete`,
                ),
              )}
              {m.tripPacks.expired.map((e) =>
                tile(
                  `Viajes vencidos sin usar (${e.currency})`,
                  e.trips,
                  `${formatPaymentAmount(e.value, e.currency)} que quedan para la plataforma`,
                ),
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {m.problemReports.opened > 0 || m.problemReports.open > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Problemas reportados por los pasajeros</CardTitle>
              <CardDescription>
                Cobros de más, rutas incompletas y salidas que no ocurrieron en viajes de bus y por
                puesto. Cada empresa los responde en su portal; aquí ves cuáles se acumulan.
              </CardDescription>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {tile(
                'Reportados en estas fechas',
                m.problemReports.opened,
                'Todas las empresas',
                '/admin/problem-reports',
              )}
              {tile(
                'Sin responder ahora',
                m.problemReports.open,
                'De cualquier fecha',
                '/admin/problem-reports',
              )}
            </div>
            {m.problemReports.byOrganization.length ? (
              <ul className="flex flex-col divide-y text-sm">
                {[...m.problemReports.byOrganization]
                  .sort((a, b) => b.open - a.open || b.opened - a.opened)
                  .map((o) => (
                    <li key={o.organization.id} className="flex justify-between gap-3 py-2">
                      <span>{o.organization.name}</span>
                      <span className="text-muted-foreground">
                        {o.opened} reportados · {o.open} sin responder
                      </span>
                    </li>
                  ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Actividad</CardTitle>
          <div className="grid gap-3 sm:grid-cols-3">
            {tile(
              'Reembolsos por atender',
              m.refundsPending,
              m.refundsSent.length
                ? `Enviados: ${m.refundsSent.map((r) => `${r.count} (${r.amount} ${r.currency})`).join(', ')}`
                : 'Ninguno enviado en estas fechas',
              '/admin/refunds',
            )}
            {tile('Usuarios nuevos', m.newUsers)}
            {tile(
              'Organizaciones activas',
              Object.values(m.activeOrganizations).reduce((a, b) => a + b, 0),
              `${m.activeOrganizations.bus_company} de autobuses · ${m.activeOrganizations.taxi_line} de taxis · ${m.activeOrganizations.moto_line} de mototaxis · ${m.activeOrganizations.terminal} terminales`,
            )}
            {tile(
              'Taxis pedidos',
              m.taxiRides.requested,
              `${m.taxiRides.completed} terminados · ${m.taxiRides.cancelledOrExpired} cancelados o vencidos`,
            )}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Cómo terminaron los pedidos de taxi y moto
              </p>
              <SegmentedBar
                label="Pedidos de taxi y moto por resultado"
                parts={[
                  { name: 'Terminados', value: m.taxiRides.completed, tone: 'primary' },
                  {
                    name: 'Cancelados o vencidos',
                    value: m.taxiRides.cancelledOrExpired,
                    tone: 'warning',
                  },
                  {
                    name: 'En curso o sin cerrar',
                    value: Math.max(
                      0,
                      m.taxiRides.requested -
                        m.taxiRides.completed -
                        m.taxiRides.cancelledOrExpired,
                    ),
                    tone: 'muted',
                  },
                ]}
              />
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Organizaciones activas por tipo</p>
              <SegmentedBar
                label="Organizaciones activas por tipo"
                parts={[
                  { name: 'Autobuses', value: m.activeOrganizations.bus_company, tone: 'primary' },
                  { name: 'Taxis', value: m.activeOrganizations.taxi_line, tone: 'teal' },
                  { name: 'Mototaxis', value: m.activeOrganizations.moto_line, tone: 'warning' },
                  { name: 'Terminales', value: m.activeOrganizations.terminal, tone: 'muted' },
                ]}
              />
            </div>
          </div>
          {signupBars.some((b) => b.value > 0) ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Usuarios nuevos por {bucketName}</p>
              <TrendChart points={signupBars} format={(v) => String(v)} label="Usuarios nuevos" />
            </div>
          ) : null}
          {rideBars.some((b) => b.value > 0) ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Taxis y motos pedidos por {bucketName}
              </p>
              <TrendChart
                points={rideBars}
                format={(v) => String(v)}
                label="Taxis y motos pedidos"
              />
            </div>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
