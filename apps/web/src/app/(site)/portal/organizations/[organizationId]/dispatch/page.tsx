import {
  SERVICE_CLASS_LABELS,
  longDate,
  isCalendarDate,
  todayInVenezuela,
  VEHICLE_AMENITY_LABELS,
  missingAmenities,
  type VehicleAmenity,
  VEHICLE_AVAILABILITY_LABELS,
  vehicleName,
  type DispatchBoard,
  type DispatchDeparture,
  type OrganizationMembershipSummary,
  type RouteSummary,
  type TripDriver,
} from '@vtp/shared-types';
import { Bus, ChevronLeft, ChevronRight, CircleCheck, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { RowTile } from '@/components/portal/list-bits';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { DOCUMENT_ALERT_TEXT, formatDate, tripProgress } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { departureWhen, shiftDate } from '@/lib/trips';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  assignTrip,
  cancelDeparture,
  confirmDeparture,
  movePassengers,
  setDelay,
  setServiceNotice,
} from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';
import { DepartureHistory } from './departure-history';
import { DispatchRefresh } from './live-refresh';
import {
  DISPATCH_STATES,
  DISPATCH_STATE_LABELS,
  busyOnOthers,
  minutesToDeparture,
  needsAction,
  stateOf,
  urgency,
  type DispatchState,
} from './states';

export default function DispatchPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/dispatch'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Dispatch params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const driverName = (driver: TripDriver) =>
  [driver.firstName, driver.lastName].filter(Boolean).join(' ') || 'Sin nombre';

/** `HH:MM`, plus the day offset when the trip ends on a later date. */
function clock(localIso: string, serviceDate: string) {
  const days = Math.round(
    (Date.parse(`${localIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${serviceDate}T00:00:00Z`)) /
      86_400_000,
  );
  return `${localIso.slice(11, 16)}${days > 0 ? ` (+${days})` : ''}`;
}

async function Dispatch({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'operations.dispatch');
  const { date: rawDate, route: rawRoute, state: rawState } = await searchParams;
  const today = todayInVenezuela();
  const date = isCalendarDate(rawDate) ? rawDate : today;
  const isToday = date === today;
  const now = new Date();
  const routeFilter = typeof rawRoute === 'string' ? rawRoute : '';
  const stateFilter =
    rawState === 'action' ? 'action' : (DISPATCH_STATES.find((value) => value === rawState) ?? '');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, board, routeList] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<DispatchBoard>(`${base}/dispatch?date=${date}`),
    apiFetch<RouteSummary[]>(`${base}/routes`),
  ]);
  const publishedRoutes = routeList.filter((r) => r.status === 'active');
  const needing = board.departures.filter(needsAction).length;
  const urgent = board.departures.filter((d) => isToday && urgency(d, now) !== null).length;
  const upcoming = board.departures.filter((d) => !d.departedAt && !d.cancellation).length;
  const assignedDrivers = new Set(
    board.departures.flatMap((d) => (d.driver && !d.cancellation ? [d.driver.userId] : [])),
  ).size;
  const counts = Object.fromEntries(DISPATCH_STATES.map((state) => [state, 0])) as Record<
    DispatchState,
    number
  >;
  for (const departure of board.departures) counts[stateOf(departure)] += 1;
  const routesToday = [
    ...new Map(board.departures.map((d) => [d.route.id, d.route.name])).entries(),
  ];
  const visible = board.departures.filter(
    (d) =>
      (!routeFilter || d.route.id === routeFilter) &&
      (!stateFilter || (stateFilter === 'action' ? needsAction(d) : stateOf(d) === stateFilter)),
  );
  // One block per route, the routes in the order of their first departure.
  const groups = [...Map.groupBy(visible, (d) => d.route.id).values()];
  const filterHref = (state: string) => {
    const query = new URLSearchParams({ date });
    if (routeFilter) query.set('route', routeFilter);
    if (state) query.set('state', state);
    return `?${query.toString()}`;
  };
  const dayHref = (day: string) => {
    const query = new URLSearchParams({ date: day });
    if (routeFilter) query.set('route', routeFilter);
    if (stateFilter) query.set('state', stateFilter);
    return `?${query.toString()}`;
  };
  // A backup car (ADR-055): the other departures of the same route that day, not left nor cancelled.
  const alternativesOf = (departure: DispatchDeparture) =>
    board.departures.filter(
      (other) =>
        other.route.id === departure.route.id &&
        other.serviceDate === departure.serviceDate &&
        other.scheduleId !== departure.scheduleId &&
        !other.departedAt &&
        !other.cancellation,
    );

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Despacho</PageTitle>
        <p className="text-sm text-muted-foreground">
          Asigna un vehículo y un conductor a cada salida. Un vehículo o un conductor no puede estar
          en dos viajes a la vez.
        </p>
      </div>
      <DispatchRefresh needing={needing} renderedAt={new Date().toISOString()} />
      <PortalStats>
        <PortalStat
          icon={Bus}
          tint="blue"
          label="Salidas del día"
          value={board.departures.length}
          note={board.departures.length ? `${upcoming} por salir` : undefined}
        />
        <PortalStat
          icon={CircleCheck}
          tint="green"
          label="Confirmadas"
          value={board.departures.filter((d) => d.operationalStatus === 'confirmed').length}
          note={upcoming ? `de ${upcoming} por salir` : undefined}
        />
        <PortalStat
          icon={TriangleAlert}
          tint="amber"
          label="Necesitan acción"
          value={needing}
          note={urgent ? `${urgent} ${urgent === 1 ? 'urgente' : 'urgentes'}` : undefined}
          tone={needing ? 'warning' : 'default'}
          href={needing ? filterHref('action') : undefined}
        />
        <PortalStat
          icon={Users}
          tint="teal"
          label="Conductores"
          value={board.drivers.length}
          note={assignedDrivers ? `${assignedDrivers} con salida hoy` : undefined}
        />
      </PortalStats>
      {urgent > 0 ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
        >
          <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong>
              {urgent} {urgent === 1 ? 'salida urgente' : 'salidas urgentes'}
            </strong>
            : sale en menos de 2 horas (o ya debió salir) y le falta vehículo, conductor o
            confirmación.
          </span>
          <Link href={filterHref('action')} className="font-medium underline">
            Verlas
          </Link>
        </p>
      ) : null}
      {publishedRoutes.length ? (
        <Card>
          <CardContent className="p-6">
            {/* Almost always everything runs: closed, unless a route is out of service. */}
            <details open={publishedRoutes.some((r) => r.serviceNotice)} className="group">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <CardTitle>Avisos de servicio</CardTitle>
                {publishedRoutes.some((r) => r.serviceNotice) ? (
                  <Badge variant="destructive">
                    {publishedRoutes.filter((r) => r.serviceNotice).length} sin servicio
                  </Badge>
                ) : (
                  <Badge variant="success">Todo funcionando</Badge>
                )}
              </summary>
              <div className="mt-4 flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <CardTitle>Avisos de servicio</CardTitle>
                  <CardDescription>
                    Si una ruta no está funcionando (sin gasolina, vía dañada, lluvia), publica un
                    aviso: la gente lo ve en la búsqueda, no puede reservar y los pasajeros con
                    boleto reciben un mensaje. Quítalo cuando vuelva a salir.
                  </CardDescription>
                </div>
                <ul className="flex flex-col divide-y">
                  {publishedRoutes.map((route) => (
                    <li key={route.id} className="flex flex-col gap-2 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{route.name}</p>
                        {route.serviceNotice ? (
                          <Badge variant="destructive">Sin servicio</Badge>
                        ) : (
                          <Badge variant="success">Funcionando</Badge>
                        )}
                      </div>
                      {route.serviceNotice ? (
                        <p className="text-sm text-muted-foreground">
                          «{route.serviceNotice.reason}» desde{' '}
                          {formatDate(route.serviceNotice.since)}.
                        </p>
                      ) : null}
                      <ActionForm
                        action={setServiceNotice}
                        hidden={{
                          organizationId: organization.id,
                          routeId: route.id,
                          ...(route.serviceNotice ? { lift: 'true' } : {}),
                        }}
                      >
                        <div className="flex flex-wrap items-end gap-2">
                          {route.serviceNotice ? (
                            <SubmitButton size="sm" variant="outline">
                              La ruta vuelve a salir
                            </SubmitButton>
                          ) : (
                            <>
                              <Input
                                name="reason"
                                required
                                minLength={5}
                                maxLength={200}
                                className="max-w-md"
                                placeholder="Motivo (lo verán los pasajeros)"
                                aria-label={`Motivo para ${route.name}`}
                              />
                              <SubmitButton
                                confirm="Se avisa públicamente a los pasajeros que esta ruta no está saliendo."
                                confirmTitle="¿Publicar el aviso?"
                                confirmLabel="Sí, publicar"
                                size="sm"
                                variant="destructive"
                              >
                                Publicar aviso
                              </SubmitButton>
                            </>
                          )}
                        </div>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="first-letter:uppercase">{longDate(date)}</CardTitle>
              <CardDescription>
                Todas las salidas publicadas del día, por hora de salida desde el origen.{' '}
                <Link
                  href={`/portal/organizations/${organization.id}/trips?date=${date}`}
                  className="font-medium text-foreground underline"
                >
                  Ver salidas y pasajeros
                </Link>
              </CardDescription>
            </div>
            <form className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Button asChild variant="outline" size="icon" aria-label="Día anterior">
                  <Link href={dayHref(shiftDate(date, -1))}>
                    <ChevronLeft aria-hidden className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant={isToday ? 'default' : 'outline'}>
                  <Link href={dayHref(today)} aria-current={isToday ? 'date' : undefined}>
                    Hoy
                  </Link>
                </Button>
                <Button asChild variant="outline" size="icon" aria-label="Día siguiente">
                  <Link href={dayHref(shiftDate(date, 1))}>
                    <ChevronRight aria-hidden className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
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
          <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
            {[
              ['', 'Todas', board.departures.length],
              ['action', 'Necesitan acción', needing],
              ...DISPATCH_STATES.map((state) => [
                state,
                DISPATCH_STATE_LABELS[state],
                counts[state],
              ]),
            ].map(([value, label, count]) => (
              <Link
                key={String(value)}
                href={filterHref(String(value))}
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
          {board.vehicles.length === 0 || board.drivers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {board.vehicles.length === 0 ? (
                <>
                  Agrega vehículos en{' '}
                  <Link
                    href={`/portal/organizations/${organization.id}/vehicles`}
                    className="underline"
                  >
                    Vehículos
                  </Link>
                  .{' '}
                </>
              ) : null}
              {board.drivers.length === 0
                ? 'Invita a tus conductores con el rol Conductor para poder asignarlos.'
                : null}
            </p>
          ) : null}
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {board.departures.length === 0
                ? 'No hay salidas ese día.'
                : 'Ninguna salida coincide con el filtro.'}
            </p>
          ) : (
            groups.map((group) => (
              <section
                key={group[0]!.route.id}
                aria-labelledby={`route-${group[0]!.route.id}`}
                className="flex flex-col gap-1"
              >
                <h3 id={`route-${group[0]!.route.id}`} className="text-sm font-semibold">
                  {group[0]!.route.name}{' '}
                  <span className="font-normal text-muted-foreground">
                    · {group.length} {group.length === 1 ? 'salida' : 'salidas'}
                  </span>
                </h3>
                <ul className="flex flex-col divide-y">
                  {group.map((departure) => {
                    const fitting = board.vehicles.filter(
                      (v) =>
                        v.mode === departure.mode &&
                        (!v.seatLayoutId ||
                          !departure.seatLayoutId ||
                          v.seatLayoutId === departure.seatLayoutId),
                    );
                    // Keep the current vehicle selectable even if it no longer fits or is inactive.
                    const vehicles =
                      departure.vehicle && !fitting.some((v) => v.id === departure.vehicle!.id)
                        ? [
                            {
                              ...departure.vehicle,
                              amenities: [] as VehicleAmenity[],
                              documentAlert: null,
                              availability: 'available' as const,
                            },
                            ...fitting,
                          ]
                        : fitting;
                    const drivers =
                      departure.driver &&
                      !board.drivers.some((d) => d.userId === departure.driver!.userId)
                        ? [departure.driver, ...board.drivers]
                        : board.drivers;
                    const busy = busyOnOthers(departure, board.departures);
                    const otherTrip = (other: DispatchDeparture | undefined) =>
                      other
                        ? ` · en otro viaje (${clock(other.departsAt, other.serviceDate)})`
                        : '';
                    // The free ones first; those on an overlapping trip last, and not selectable.
                    const rank = <T extends { id: string }>(
                      list: T[],
                      taken: Map<string, unknown>,
                    ) =>
                      [...list].sort((a, b) => Number(taken.has(a.id)) - Number(taken.has(b.id)));
                    const sortedVehicles = rank(vehicles, busy.vehicles);
                    // What the schedule promises and a unit lacks (ADR-284). A unit the board does
                    // not list (inactive, other layout) has unknown amenities: no warning for it.
                    const lacks = (vehicleId: string) => {
                      const unit = board.vehicles.find((v) => v.id === vehicleId);
                      return unit ? missingAmenities(departure.amenities, unit.amenities) : [];
                    };
                    const assignedLacks = departure.vehicle ? lacks(departure.vehicle.id) : [];
                    const sortedDrivers = rank(
                      drivers.map((d) => ({ ...d, id: d.userId })),
                      busy.drivers,
                    );
                    const key = `${departure.scheduleId}-${departure.serviceDate}`;
                    const state = stateOf(departure);
                    const rush = isToday ? urgency(departure, now) : null;
                    return (
                      <li
                        key={key}
                        className={
                          'flex flex-col gap-3 py-3 ' +
                          (rush ? '-mx-3 rounded-lg bg-warning/5 px-3' : '')
                        }
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <RowTile>{clock(departure.departsAt, departure.serviceDate)}</RowTile>
                            <span className="text-sm text-muted-foreground tabular-nums">
                              llega {clock(departure.arrivesAt, departure.serviceDate)}
                            </span>
                            <span>{departure.route.name}</span>
                            <Badge variant="outline">
                              {SERVICE_CLASS_LABELS[departure.serviceClass]}
                            </Badge>
                            {departure.cancellation ? (
                              <Badge variant="destructive">{tripProgress(departure)}</Badge>
                            ) : tripProgress(departure) ? (
                              <Badge variant="secondary">{tripProgress(departure)}</Badge>
                            ) : departure.operationalStatus === 'confirmed' ? (
                              <Badge variant="success">Confirmada</Badge>
                            ) : departure.operationalStatus === 'vehicle_unavailable' ? (
                              <Badge variant="destructive">Vehículo no disponible</Badge>
                            ) : departure.vehicle && departure.driver ? (
                              <Badge variant="warning">Pendiente de confirmar</Badge>
                            ) : (
                              <Badge variant="warning">Por asignar</Badge>
                            )}
                            {departure.delay && !departure.departedAt ? (
                              <Badge variant="warning">Retraso {departure.delay.minutes} min</Badge>
                            ) : null}
                            {rush ? (
                              <Badge variant={rush === 'late' ? 'destructive' : 'warning'}>
                                {departureWhen(minutesToDeparture(departure, now))}
                              </Badge>
                            ) : null}
                          </div>
                          <span className="text-sm text-muted-foreground">
                            {departure.soldSeats} vendidos · {departure.heldSeats} apartados de{' '}
                            {departure.capacity}
                            {departure.tripId ? (
                              <>
                                {' · '}
                                <Link
                                  href={`/portal/organizations/${organization.id}/trips/${departure.tripId}`}
                                  className="hover:underline"
                                >
                                  Pasajeros
                                </Link>
                              </>
                            ) : null}
                          </span>
                        </div>
                        {departure.cancellation ? (
                          <p className="text-sm text-muted-foreground">
                            Motivo: «{departure.cancellation.reason}». Las reservas se cancelaron y
                            las pagadas se reembolsan completas.
                          </p>
                        ) : (
                          <>
                            <ActionForm
                              action={assignTrip}
                              hidden={{
                                organizationId: organization.id,
                                scheduleId: departure.scheduleId,
                                serviceDate: departure.serviceDate,
                              }}
                            >
                              <fieldset className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                                <legend className="sr-only">
                                  Asignar la salida de las{' '}
                                  {clock(departure.departsAt, departure.serviceDate)} de{' '}
                                  {departure.route.name}
                                </legend>
                                <Field label="Vehículo" htmlFor={`vehicle-${key}`}>
                                  <Select
                                    id={`vehicle-${key}`}
                                    name="vehicleId"
                                    defaultValue={departure.vehicle?.id ?? ''}
                                  >
                                    <option value="">Sin vehículo</option>
                                    {sortedVehicles.map((vehicle) => (
                                      <option
                                        key={vehicle.id}
                                        value={vehicle.id}
                                        disabled={
                                          vehicle.availability !== 'available' ||
                                          (busy.vehicles.has(vehicle.id) &&
                                            departure.vehicle?.id !== vehicle.id)
                                        }
                                      >
                                        {vehicleName(vehicle)}
                                        {vehicle.amenities.length
                                          ? ` · ${vehicle.amenities.map((a) => VEHICLE_AMENITY_LABELS[a]).join(', ')}`
                                          : ''}
                                        {lacks(vehicle.id).length
                                          ? ` · ⚠ le falta: ${lacks(vehicle.id)
                                              .map((a) => VEHICLE_AMENITY_LABELS[a])
                                              .join(', ')}`
                                          : ''}
                                        {vehicle.availability !== 'available'
                                          ? ` · ${VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}`
                                          : ''}
                                        {vehicle.documentAlert
                                          ? ` · ${DOCUMENT_ALERT_TEXT[vehicle.documentAlert]}`
                                          : ''}
                                        {otherTrip(busy.vehicles.get(vehicle.id))}
                                      </option>
                                    ))}
                                  </Select>
                                </Field>
                                <Field label="Conductor" htmlFor={`driver-${key}`}>
                                  <Select
                                    id={`driver-${key}`}
                                    name="driverUserId"
                                    defaultValue={departure.driver?.userId ?? ''}
                                  >
                                    <option value="">Sin conductor</option>
                                    {sortedDrivers.map((driver) => (
                                      <option
                                        key={driver.userId}
                                        value={driver.userId}
                                        disabled={
                                          busy.drivers.has(driver.userId) &&
                                          departure.driver?.userId !== driver.userId
                                        }
                                      >
                                        {driverName(driver)}
                                        {otherTrip(busy.drivers.get(driver.userId))}
                                      </option>
                                    ))}
                                  </Select>
                                </Field>
                                <div className="flex flex-wrap gap-2">
                                  <SubmitButton size="sm" variant="outline">
                                    Guardar
                                  </SubmitButton>
                                  {state !== 'confirmed' ? (
                                    <SubmitButton size="sm" name="intent" value="confirm">
                                      Asignar y confirmar
                                    </SubmitButton>
                                  ) : null}
                                </div>
                              </fieldset>
                              {assignedLacks.length ? (
                                <p
                                  role="status"
                                  className="mt-2 flex items-start gap-2 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-sm text-amber-950 dark:text-amber-300"
                                >
                                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                                  <span>
                                    Este servicio promete{' '}
                                    {assignedLacks.map((a) => VEHICLE_AMENITY_LABELS[a]).join(', ')}{' '}
                                    y la unidad asignada no lo tiene. Puedes dejarla, pero el
                                    pasajero verá en su boleto lo que sí tiene la unidad.
                                  </span>
                                </p>
                              ) : null}
                            </ActionForm>
                            {departure.tripId &&
                            departure.vehicle &&
                            departure.driver &&
                            !departure.departedAt ? (
                              departure.operationalStatus === 'confirmed' ? (
                                <p className="text-sm text-green-700 dark:text-green-400">
                                  Salida confirmada por el transportista
                                  {departure.confirmedAt
                                    ? ` · ${formatDate(departure.confirmedAt)}`
                                    : ''}
                                  . Las reservas están habilitadas.
                                </p>
                              ) : (
                                <ActionForm
                                  action={confirmDeparture}
                                  hidden={{
                                    organizationId: organization.id,
                                    scheduleId: departure.scheduleId,
                                    serviceDate: departure.serviceDate,
                                  }}
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    {departure.operationalStatus === 'vehicle_unavailable' ? (
                                      <p className="text-sm text-destructive">
                                        La unidad asignada está averiada o en mantenimiento. Cambia
                                        el vehículo y vuelve a confirmar.
                                      </p>
                                    ) : (
                                      <p className="text-sm text-muted-foreground">
                                        La salida aún no acepta reservas. Confirma que el servicio
                                        se realizará.
                                      </p>
                                    )}
                                    <SubmitButton size="sm">Confirmar que saldrá</SubmitButton>
                                  </div>
                                </ActionForm>
                              )
                            ) : null}
                            {departure.tripId &&
                            !departure.departedAt &&
                            departure.soldSeats + departure.heldSeats > 0 &&
                            alternativesOf(departure).length ? (
                              <details className="text-sm">
                                <summary className="cursor-pointer text-muted-foreground">
                                  Mover los pasajeros a otra salida (carro de respaldo)
                                </summary>
                                <div className="mt-2">
                                  <ActionForm
                                    action={movePassengers}
                                    hidden={{
                                      organizationId: organization.id,
                                      fromTripId: departure.tripId,
                                    }}
                                  >
                                    <p className="text-sm text-muted-foreground">
                                      Si este carro no puede salir, pasa a sus pasajeros a otra
                                      salida de la misma ruta: conservan su puesto si está libre, no
                                      pagan nada más y les avisamos. Los que ya abordaron se quedan.
                                    </p>
                                    <div className="flex flex-wrap items-end gap-2">
                                      <Select
                                        name="target"
                                        aria-label="Salida de destino"
                                        className="max-w-xs"
                                      >
                                        {alternativesOf(departure).map((other) => (
                                          <option
                                            key={`${other.scheduleId}|${other.serviceDate}`}
                                            value={`${other.scheduleId}|${other.serviceDate}`}
                                          >
                                            {clock(other.departsAt, other.serviceDate)} ·{' '}
                                            {other.capacity - other.soldSeats - other.heldSeats}{' '}
                                            libres
                                            {other.vehicle
                                              ? ` · ${vehicleName(other.vehicle)}`
                                              : ''}
                                          </option>
                                        ))}
                                      </Select>
                                      <SubmitButton size="sm" variant="outline">
                                        Mover pasajeros
                                      </SubmitButton>
                                    </div>
                                  </ActionForm>
                                </div>
                              </details>
                            ) : null}
                            {departure.departedAt || !departure.tripId ? null : (
                              <details className="text-sm">
                                <summary className="cursor-pointer text-muted-foreground">
                                  Avisar un retraso
                                </summary>
                                <div className="mt-2">
                                  <ActionForm
                                    action={setDelay}
                                    hidden={{
                                      organizationId: organization.id,
                                      tripId: departure.tripId,
                                    }}
                                  >
                                    <p className="text-sm text-muted-foreground">
                                      Avisamos a quienes tienen boleto. Pon 0 para volver a la hora
                                      normal.
                                    </p>
                                    <div className="flex flex-wrap items-end gap-2">
                                      <Input
                                        name="minutes"
                                        type="number"
                                        required
                                        min={0}
                                        max={240}
                                        defaultValue={departure.delay?.minutes ?? 30}
                                        className="w-28"
                                        aria-label="Minutos de retraso"
                                      />
                                      <Input
                                        name="reason"
                                        maxLength={200}
                                        className="max-w-md"
                                        defaultValue={departure.delay?.reason ?? ''}
                                        placeholder="Motivo (opcional)"
                                        aria-label="Motivo del retraso"
                                      />
                                      <SubmitButton size="sm" variant="outline">
                                        Avisar
                                      </SubmitButton>
                                    </div>
                                  </ActionForm>
                                </div>
                              </details>
                            )}
                            {departure.departedAt ? null : (
                              <details className="text-sm">
                                <summary className="cursor-pointer text-muted-foreground">
                                  Cancelar esta salida
                                </summary>
                                <div className="mt-2">
                                  <ActionForm
                                    action={cancelDeparture}
                                    hidden={{
                                      organizationId: organization.id,
                                      scheduleId: departure.scheduleId,
                                      serviceDate: departure.serviceDate,
                                    }}
                                  >
                                    <p className="text-sm text-muted-foreground">
                                      Se cancelan las {departure.soldSeats + departure.heldSeats}{' '}
                                      plazas vendidas o apartadas; las pagadas se reembolsan
                                      completas (tarifa y cargo por servicio) y la empresa asume el
                                      cargo. Avisamos a cada pasajero con el motivo.
                                    </p>
                                    <div className="flex flex-wrap items-end gap-2">
                                      <Input
                                        name="reason"
                                        required
                                        minLength={5}
                                        maxLength={300}
                                        className="max-w-md"
                                        placeholder="Motivo (lo verán los pasajeros)"
                                        aria-label="Motivo de la cancelación"
                                      />
                                      <SubmitButton
                                        size="sm"
                                        variant="destructive"
                                        confirm={`¿Cancelar la salida de las ${clock(departure.departsAt, departure.serviceDate)} de ${departure.route.name}? Se cancelan ${departure.soldSeats + departure.heldSeats} plazas y las pagadas se reembolsan completas. No se puede deshacer.`}
                                      >
                                        Cancelar salida
                                      </SubmitButton>
                                    </div>
                                  </ActionForm>
                                </div>
                              </details>
                            )}
                          </>
                        )}
                        {departure.tripId ? (
                          <DepartureHistory
                            organizationId={organization.id}
                            tripId={departure.tripId}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}
