import {
  addDaysIso,
  formatPaymentAmount,
  longDate,
  todayInVenezuela,
  type OrganizationMembershipSummary,
  type SalesReport,
  type TripSummary,
} from '@vtp/shared-types';
import { Banknote, Bus, ClipboardList, Route, Ticket, TriangleAlert, Wallet } from 'lucide-react';
import Link from 'next/link';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { TrendChart } from '@/components/charts/trend-chart';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { tripProgress } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';

const hour = (time: string) => time.slice(0, 5);

/** A trip still to leave: not cancelled, not departed. */
const pending = (t: TripSummary) => !t.cancellation && !t.departedAt;

/**
 * VenRuta Pro's "Panel de transporte": today's figures, the next departures, quick actions, the
 * week's sales and the operational alerts. Each block shows only what the member's role can see.
 */
export async function OrgDashboard({ membership }: { membership: OrganizationMembershipSummary }) {
  const { organization, permissions } = membership;
  const can = (p: string) => (permissions as string[]).includes(p);
  const base = `/organizations/${encodeURIComponent(organization.id)}`;
  const href = `/portal/organizations/${organization.id}`;
  const today = todayInVenezuela();
  const from = addDaysIso(today, -6);
  const canTrips = can('bookings.view');
  const canSales = can('reports.view') && can('finance.view');
  const [trips, sales] = await Promise.all([
    canTrips ? apiFetch<TripSummary[]>(`${base}/trips?date=${today}`) : null,
    canSales ? apiFetch<SalesReport>(`${base}/reports/sales?from=${from}&to=${today}`) : null,
  ]);

  const upcoming = (trips ?? [])
    .filter(pending)
    .sort((a, b) => a.departureTime.localeCompare(b.departureTime));
  const inProgress = (trips ?? []).filter((t) => t.departedAt && !t.arrivedAt && !t.cancellation);
  const seatsSold = (trips ?? []).reduce((sum, t) => sum + t.soldSeats, 0);
  const unassigned = upcoming.filter((t) => !t.vehicle || !t.driver);

  const currency = sales?.totals[0]?.currency ?? 'USD';
  const week = sales
    ? Array.from({ length: 7 }, (_, i) => {
        const date = addDaysIso(from, i);
        const row = sales.byDay.find((d) => d.date === date && d.currency === currency);
        return {
          label: new Date(`${date}T12:00:00-04:00`).toLocaleDateString('es-VE', {
            weekday: 'short',
          }),
          value: Number(row?.gross ?? 0),
        };
      })
    : null;
  const weekTotal = week?.reduce((sum, d) => sum + d.value, 0) ?? 0;
  const money = (amount: number) => formatPaymentAmount(amount.toFixed(2), currency);

  const actions = [
    ...(canTrips ? [{ href: `${href}/trips`, label: 'Ver viajes', icon: Bus }] : []),
    ...(can('routes.manage') || can('routes.view')
      ? [{ href: `${href}/routes`, label: 'Gestionar rutas', icon: Route }]
      : []),
    ...(can('operations.dispatch')
      ? [{ href: `${href}/dispatch`, label: 'Despachar', icon: ClipboardList }]
      : []),
    ...(can('reports.view')
      ? [{ href: `${href}/reports`, label: 'Ver ventas', icon: Banknote }]
      : []),
    ...(can('finance.view') ? [{ href: `${href}/payments`, label: 'Cobros', icon: Wallet }] : []),
  ];

  return (
    <>
      {trips || sales ? (
        <PortalStats>
          {trips ? (
            <>
              <PortalStat
                icon={Bus}
                tint="blue"
                label="Viajes programados"
                value={upcoming.length}
                note="hoy, por salir"
              />
              <PortalStat
                icon={Bus}
                tint="teal"
                label="Viajes en curso"
                value={inProgress.length}
              />
              <PortalStat
                icon={Ticket}
                tint="green"
                label="Boletos vendidos"
                value={seatsSold}
                note="hoy"
              />
            </>
          ) : null}
          {week ? (
            <PortalStat
              icon={Banknote}
              tint="amber"
              label="Ventas de la semana"
              value={money(weekTotal)}
              note="7 días"
            />
          ) : null}
        </PortalStats>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {trips ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-6">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm tracking-wide uppercase">
                    Próximas salidas
                  </CardTitle>
                  <Link href={`${href}/trips`} className="text-sm text-primary hover:underline">
                    Ver todos
                  </Link>
                </div>
                {upcoming.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No hay viajes próximos programados.
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y">
                    {upcoming.slice(0, 6).map((trip) => (
                      <li key={trip.id}>
                        <Link
                          href={`${href}/trips/${trip.id}`}
                          className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-muted/40"
                        >
                          <span className="flex items-center gap-3">
                            <span className="text-lg font-semibold tabular-nums">
                              {hour(trip.departureTime)}
                            </span>
                            <span className="text-sm">{trip.route.name}</span>
                          </span>
                          <span className="flex items-center gap-2 text-sm text-muted-foreground">
                            {trip.soldSeats}/{trip.capacity} vendidos
                            {!trip.vehicle || !trip.driver ? (
                              <Badge variant="warning">Sin asignar</Badge>
                            ) : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
          {week ? (
            <Card>
              <CardContent className="flex flex-col gap-4 p-6">
                <CardTitle className="text-sm tracking-wide uppercase">
                  Ventas de la semana
                </CardTitle>
                <TrendChart points={week} format={money} label="Ventas de la semana" />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
          {actions.length ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-6">
                <CardTitle className="text-sm tracking-wide uppercase">Acciones rápidas</CardTitle>
                <div className="grid grid-cols-2 gap-3">
                  {actions.map(({ href: to, label, icon: Icon }) => (
                    <Link
                      key={label}
                      href={to}
                      className="flex flex-col items-center gap-2 rounded-lg border p-4 text-center text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <Icon className="h-5 w-5 text-primary" />
                      {label}
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
          {trips ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-6">
                <CardTitle className="flex items-center gap-2 text-sm tracking-wide uppercase">
                  <TriangleAlert className="h-4 w-4 text-warning" />
                  Alertas operativas
                </CardTitle>
                {unassigned.length ? (
                  <Link
                    href={can('operations.dispatch') ? `${href}/dispatch` : `${href}/trips`}
                    className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
                  >
                    Hay{' '}
                    {unassigned.length === 1
                      ? '1 viaje próximo'
                      : `${unassigned.length} viajes próximos`}{' '}
                    sin vehículo o conductor asignado.
                  </Link>
                ) : (
                  <p className="text-sm text-muted-foreground">Sin alertas por ahora.</p>
                )}
                {(trips ?? [])
                  .filter((t) => t.cancellation)
                  .slice(0, 3)
                  .map((t) => (
                    <p key={t.id} className="text-sm text-muted-foreground">
                      {hour(t.departureTime)} {t.route.name}: {tripProgress(t)}
                    </p>
                  ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

export const dashboardDate = () => {
  const date = longDate(`${todayInVenezuela()}T12:00:00-04:00`);
  return date.charAt(0).toUpperCase() + date.slice(1);
};
