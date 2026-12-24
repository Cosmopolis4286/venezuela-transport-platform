import {
  BOARDING_ISSUE_LABELS,
  SERVICE_CLASS_LABELS,
  longDate,
  networkClock,
  type BoardingIssue,
  isCalendarDate,
  todayInVenezuela,
  type TripSummary,
} from '@vtp/shared-types';
import {
  Armchair,
  Bus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Ticket,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { OccupancyBar, RowTile } from '@/components/portal/list-bits';
import { AssignmentLine, TripStateBadge } from '@/components/portal/trip-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { tripProgress } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  TRIP_STATES,
  TRIP_STATE_LABELS,
  departureWhen,
  isFull,
  minutesUntilDeparture,
  missingAssignment,
  seatsFree,
  shiftDate,
  tripState,
  type TripState,
} from '@/lib/trips';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function TripsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/trips'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Trips params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type StateFilter = TripState | 'attention' | '';

async function Trips({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'bookings.view',
  );
  const { date: rawDate, state: rawState, route: rawRoute } = await searchParams;
  const now = new Date();
  const today = todayInVenezuela(now);
  const date = isCalendarDate(rawDate) ? rawDate : today;
  const isToday = date === today;
  const stateFilter: StateFilter =
    rawState === 'attention' ? 'attention' : (TRIP_STATES.find((s) => s === rawState) ?? '');
  const routeFilter = typeof rawRoute === 'string' ? rawRoute : '';
  const canDispatch = permissions.includes('operations.dispatch');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [trips, issues] = await Promise.all([
    apiFetch<TripSummary[]>(`${base}/trips?date=${date}`),
    apiFetch<BoardingIssue[]>(`${base}/tickets/boarding-issues?date=${date}`),
  ]);

  const counts = Object.fromEntries(TRIP_STATES.map((s) => [s, 0])) as Record<TripState, number>;
  for (const trip of trips) counts[tripState(trip)] += 1;
  const lacking = trips.filter((t) => missingAssignment(t).length > 0);
  const routesToday = [...new Map(trips.map((t) => [t.route.id, t.route.name])).entries()];
  const visible = trips.filter(
    (t) =>
      (!routeFilter || t.route.id === routeFilter) &&
      (!stateFilter ||
        (stateFilter === 'attention'
          ? missingAssignment(t).length > 0
          : tripState(t) === stateFilter)),
  );
  // The next departure of today that has not left (and is not already late): the one to look after first.
  const nextId = isToday
    ? trips.find((t) => tripState(t) === 'upcoming' && minutesUntilDeparture(t, now) > -5)?.id
    : undefined;

  const live = trips.filter((t) => !t.cancellation);
  const capacity = live.reduce((n, t) => n + t.capacity, 0);
  const sold = live.reduce((n, t) => n + t.soldSeats, 0);
  const held = live.reduce((n, t) => n + t.heldSeats, 0);
  const free = live.reduce((n, t) => n + seatsFree(t), 0);
  const occupancy = capacity > 0 ? Math.round((sold / capacity) * 100) : 0;

  const hrefFor = (next: { date?: string; state?: string }) => {
    const query = new URLSearchParams({ date: next.date ?? date });
    if (routeFilter) query.set('route', routeFilter);
    const state = next.state === undefined ? stateFilter : next.state;
    if (state) query.set('state', state);
    return `?${query.toString()}`;
  };
  const tripHref = (trip: TripSummary) =>
    `/portal/organizations/${organization.id}/trips/${trip.id}`;
  const dispatchHref = `/portal/organizations/${organization.id}/dispatch?date=${date}`;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Salidas y pasajeros</PageTitle>
      </div>
      {isToday ? <AutoRefresh seconds={60} /> : null}
      <PortalStats>
        <PortalStat
          icon={Bus}
          tint="blue"
          label="Salidas"
          value={trips.length}
          note={trips.length ? `${counts.upcoming} por salir` : undefined}
        />
        <PortalStat
          icon={Ticket}
          tint="green"
          label="Vendidos"
          value={sold}
          note={capacity > 0 ? `${occupancy}% de ocupación` : undefined}
        />
        <PortalStat
          icon={Clock}
          tint="amber"
          label="Apartados"
          value={held}
          note={held > 0 ? 'sin pagar todavía' : undefined}
        />
        <PortalStat
          icon={Armchair}
          tint="teal"
          label="Libres"
          value={free}
          note={capacity > 0 ? `de ${capacity} puestos` : undefined}
        />
      </PortalStats>
      {lacking.length > 0 ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
        >
          <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong>
              {lacking.length} {lacking.length === 1 ? 'salida sin' : 'salidas sin'} vehículo o
              conductor
            </strong>{' '}
            y todavía no {lacking.length === 1 ? 'ha salido' : 'han salido'}.
          </span>
          <Link href={hrefFor({ state: 'attention' })} className="font-medium underline">
            Verlas
          </Link>
          {canDispatch ? (
            <>
              <span aria-hidden>·</span>
              <Link href={`${dispatchHref}&state=action`} className="font-medium underline">
                Asignarlas en Despacho
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {issues.length ? <BoardingIssues issues={issues} /> : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="first-letter:uppercase">
                {longDate(date)}
                {isToday ? (
                  <Badge variant="default" className="ml-2 align-middle">
                    Hoy
                  </Badge>
                ) : null}
              </CardTitle>
              <CardDescription>
                Salidas con reservas, por hora de salida desde el origen.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <nav aria-label="Cambiar de día" className="flex items-center gap-1">
                <Button asChild variant="outline" size="icon" aria-label="Día anterior">
                  <Link href={hrefFor({ date: shiftDate(date, -1) })}>
                    <ChevronLeft aria-hidden className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant={isToday ? 'default' : 'outline'}>
                  <Link href={hrefFor({ date: today })} aria-current={isToday ? 'date' : undefined}>
                    Hoy
                  </Link>
                </Button>
                <Button asChild variant="outline" size="icon" aria-label="Día siguiente">
                  <Link href={hrefFor({ date: shiftDate(date, 1) })}>
                    <ChevronRight aria-hidden className="h-4 w-4" />
                  </Link>
                </Button>
              </nav>
              <form className="flex flex-wrap gap-2">
                <Input
                  type="date"
                  name="date"
                  defaultValue={date}
                  aria-label="Fecha"
                  className="w-auto"
                />
                {routesToday.length > 1 ? (
                  <Select
                    name="route"
                    defaultValue={routeFilter}
                    aria-label="Ruta"
                    className="w-auto"
                  >
                    <option value="">Todas las rutas</option>
                    {routesToday.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                ) : null}
                {stateFilter ? <input type="hidden" name="state" value={stateFilter} /> : null}
                <Button type="submit" variant="outline">
                  Ver
                </Button>
              </form>
            </div>
          </div>
          {trips.length > 0 ? (
            <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
              {(
                [
                  ['', 'Todas', trips.length],
                  ...(lacking.length > 0
                    ? ([['attention', 'Sin vehículo o conductor', lacking.length]] as const)
                    : []),
                  ...TRIP_STATES.map((s) => [s, TRIP_STATE_LABELS[s], counts[s]] as const),
                ] as readonly (readonly [string, string, number])[]
              ).map(([value, label, count]) => (
                <Link
                  key={value}
                  href={hrefFor({ state: value })}
                  aria-current={stateFilter === value ? 'true' : undefined}
                  className={
                    'rounded-full border px-3 py-1 text-sm hover:bg-muted ' +
                    (stateFilter === value ? 'border-primary bg-primary/10 font-medium' : '')
                  }
                >
                  {label} <span className="tabular-nums">({count})</span>
                </Link>
              ))}
            </nav>
          ) : null}
          {trips.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p>No hay salidas con reservas para ese día.</p>
              <p className="flex flex-wrap gap-x-3">
                {!isToday ? (
                  <Link
                    href={hrefFor({ date: today })}
                    className="font-medium text-foreground underline"
                  >
                    Ver hoy
                  </Link>
                ) : (
                  <Link
                    href={hrefFor({ date: shiftDate(date, 1) })}
                    className="font-medium text-foreground underline"
                  >
                    Ver mañana
                  </Link>
                )}
                {canDispatch ? (
                  <Link href={dispatchHref} className="font-medium text-foreground underline">
                    Ver las salidas publicadas en Despacho
                  </Link>
                ) : null}
              </p>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p>Ninguna salida coincide con ese filtro.</p>
              <Link
                href={`?${new URLSearchParams({ date }).toString()}`}
                className="w-fit font-medium text-foreground underline"
              >
                Ver todas las salidas
              </Link>
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {visible.map((trip) => {
                const state = tripState(trip);
                const progress = tripProgress(trip);
                const minutes = minutesUntilDeparture(trip, now);
                const when = isToday && state === 'upcoming' ? departureWhen(minutes) : null;
                const overdue = when !== null && minutes <= -5;
                return (
                  <li
                    key={trip.id}
                    className={
                      'flex flex-wrap items-center justify-between gap-3 py-3 ' +
                      (trip.id === nextId ? '-mx-3 rounded-lg bg-primary/5 px-3' : '')
                    }
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <RowTile>{trip.departureTime.slice(0, 5)}</RowTile>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={tripHref(trip)} className="font-medium hover:underline">
                            {trip.route.name}
                          </Link>
                          <Badge variant="outline">{SERVICE_CLASS_LABELS[trip.serviceClass]}</Badge>
                          <TripStateBadge trip={trip} />
                          {trip.id === nextId ? <Badge>Próxima</Badge> : null}
                          {trip.delay && state === 'upcoming' ? (
                            <Badge variant="warning" title={trip.delay.reason ?? undefined}>
                              Retraso de {trip.delay.minutes} min
                            </Badge>
                          ) : null}
                          {isFull(trip) && state === 'upcoming' ? (
                            <Badge variant="success">Lleno</Badge>
                          ) : null}
                        </div>
                        <OccupancyBar
                          sold={trip.soldSeats}
                          held={trip.heldSeats}
                          capacity={trip.capacity}
                        />
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                          <AssignmentLine trip={trip} />
                          {when ? (
                            <span className={overdue ? 'font-medium text-warning' : undefined}>
                              · {when}
                            </span>
                          ) : null}
                          {state === 'cancelled' ? (
                            <span>· Cancelada: {trip.cancellation?.reason}</span>
                          ) : progress && state !== 'upcoming' ? (
                            <span>· {progress}</span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={tripHref(trip)}>Lista de pasajeros</Link>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/**
 * Boardings checked without signal that, once they reached the API, turned out to be a ticket
 * already used (another unit or driver) or one whose booking had been cancelled (ADR-049).
 */
function BoardingIssues({ issues }: { issues: BoardingIssue[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Abordajes sin señal para revisar ({issues.length})</CardTitle>
          <CardDescription>
            Los conductores validan con la lista guardada en su teléfono cuando no hay señal, y lo
            envían al volver la señal. Estos boletos se aceptaron dos veces o su reserva ya estaba
            cancelada: habla con los conductores y, si hace falta, con el pasajero.
          </CardDescription>
        </div>
        <ul className="flex flex-col divide-y">
          {issues.map((issue) => (
            <li key={issue.id} className="flex flex-col gap-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="destructive">{BOARDING_ISSUE_LABELS[issue.kind]}</Badge>
                <span className="font-medium">
                  {issue.bookingCode} · puesto {issue.seatNumber} · {issue.passengerName}
                </span>
              </div>
              <p className="text-muted-foreground">
                {issue.route.name}
                {issue.first
                  ? ` · primero: ${networkClock(issue.first.boardedAt)} con ${issue.first.driverName ?? 'otro conductor'}`
                  : ''}{' '}
                · sin señal: {networkClock(issue.second.boardedAt)} con{' '}
                {issue.second.driverName ?? 'un conductor'}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
