import {
  LIVE_MAP_LABELS,
  LIVE_MAP_VISIBILITIES,
  LIVE_SHARING_LABELS,
  LIVE_SHARINGS,
  type RouteGeometry,
  PAYEE_LABELS,
  PAYEES,
  ROUTE_SCOPE_LABELS,
  ROUTE_SCOPES,
  CURRENCIES,
  DAY_OF_WEEK_LABELS,
  ROUTE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  SERVICE_CLASS_LABELS,
  MAX_HEADWAY_MINUTES,
  MIN_HEADWAY_MINUTES,
  SERVICE_CLASSES,
  formatDuration,
  type OrganizationMembershipSummary,
  CLOSURE_REASON_MAX,
  CLOSURE_REASON_MIN,
  type Route,
  type ScheduleClosure,
  type SeatLayout,
  type Stop,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { DataTable } from '@/components/ui/data-table';
import { PageTitle } from '@/components/layout/page-header';
import { DateRangeGuard } from '@/components/form/date-range-guard';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RouteEditor } from '@/components/portal/route-editor';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import {
  addClosure,
  addSchedule,
  changeRouteStatus,
  deleteRoute,
  deleteSchedule,
  removeClosure,
  saveFares,
  setScheduleActive,
  setScheduleAmenities,
  setScheduleEmptySeats,
  setScheduleMinimum,
  setScheduleLayout,
  updateRoute,
  setDoorPickup,
  setRouteDistance,
  setDriverDepartures,
  setLiveMap,
  setRoutePayee,
  setRouteGeometry,
  removeRouteGeometry,
} from '../actions';
import { RouteTrackPreview } from '@/components/portal/route-track-preview';
import { LoadingBlock } from '@/components/ui/loading-block';
import { AmenityBadges, AmenityFields } from '../../vehicles/vehicle-bits';

export default function RoutePage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/routes/[routeId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <RouteDetail params={params} />
    </Suspense>
  );
}

/** Mon–Sun order for display; values follow Date#getUTCDay (0 = Sunday). */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function daysLabel(days: number[]): string {
  if (days.length === 7) return 'Todos los días';
  if (days.join() === '1,2,3,4,5') return 'Lunes a viernes';
  if (days.join() === '0,6') return 'Fines de semana';
  return WEEK.filter((d) => days.includes(d))
    .map((d) => DAY_OF_WEEK_LABELS[d]!.slice(0, 3))
    .join(', ');
}

async function RouteDetail({
  params,
}: {
  params: Promise<{ organizationId: string; routeId: string }>;
}) {
  const { organizationId, routeId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization, permissions }, route, layouts, closures, geometry] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<Route>(`${base}/routes/${encodeURIComponent(routeId)}`),
    apiFetch<SeatLayout[]>(`${base}/seat-layouts`),
    apiFetch<ScheduleClosure[]>(`${base}/routes/${encodeURIComponent(routeId)}/closures`),
    apiFetch<RouteGeometry>(`${base}/routes/${encodeURIComponent(routeId)}/geometry`),
  ]);
  const canManage = permissions.includes('routes.manage');
  const hidden = { organizationId: organization.id, routeId: route.id };
  const origin = route.stops[0]!;
  const destination = route.stops.at(-1)!;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{route.name}</PageTitle>
          <Badge variant={statusVariant(route.status === 'draft' ? 'pending' : route.status)}>
            {ROUTE_STATUS_LABELS[route.status]}
          </Badge>
          <Badge variant="outline">{TRANSPORT_MODE_LABELS[route.mode]}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {origin.stop.city} → {destination.stop.city} · {route.stops.length} paradas ·{' '}
          {formatDuration(destination.minutesFromOrigin)}
        </p>
      </div>

      {canManage ? <Publish route={route} hidden={hidden} /> : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tipo de servicio y cobro</CardTitle>
            <CardDescription>
              {ROUTE_SCOPE_LABELS[route.scope]} · cobra:{' '}
              <strong>{PAYEE_LABELS[route.payee]}</strong>
              {route.payeeOverride ? ' (elegido para esta ruta)' : ' (por defecto)'}. Por defecto,
              las rutas interurbanas le pagan a la empresa o línea y las urbanas o suburbanas al
              conductor asignado a cada viaje. Si tu empresa cobra con sus propias cuentas, les
              pagas tú a tus conductores. El cambio vale para las ventas desde ahora.
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm action={setRoutePayee} hidden={hidden}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Tipo de servicio" htmlFor="scope">
                  <Select id="scope" name="scope" defaultValue={route.scope}>
                    {ROUTE_SCOPES.map((scope) => (
                      <option key={scope} value={scope}>
                        {ROUTE_SCOPE_LABELS[scope]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quién cobra" htmlFor="payeeOverride">
                  <Select
                    id="payeeOverride"
                    name="payeeOverride"
                    defaultValue={route.payeeOverride ?? ''}
                  >
                    <option value="">Según el tipo de servicio</option>
                    {PAYEES.map((payee) => (
                      <option key={payee} value={payee}>
                        {PAYEE_LABELS[payee]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div>
                <SubmitButton variant="outline">Guardar cobro</SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Kilómetros de la ruta</CardTitle>
            <CardDescription>
              {route.distanceKm
                ? `${route.distanceKm} km.`
                : 'Sin kilómetros: no se puede sugerir tarifa para esta ruta.'}{' '}
              Con los kilómetros y los costos que tus conductores comparten, «Rentabilidad por
              salida» te dice cuánto cobrar por pasajero para cubrir los costos. Es solo una ayuda:
              la tarifa la fijas tú.
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm action={setRouteDistance} hidden={hidden}>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Kilómetros" htmlFor="distanceKm">
                  <Input
                    id="distanceKm"
                    name="distanceKm"
                    inputMode="decimal"
                    placeholder="410.5"
                    defaultValue={route.distanceKm ?? ''}
                    className="max-w-32"
                  />
                </Field>
                <SubmitButton variant="outline">Guardar</SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Recogida en la puerta</CardTitle>
            <CardDescription>
              {route.doorPickupSurcharge
                ? `Activada: cada pasajero que pide que lo busquen en su casa paga ${route.doorPickupSurcharge} más sobre la tarifa (en la moneda de la tarifa; en bolívares al BCV).`
                : 'Desactivada: los pasajeros suben en las paradas.'}{' '}
              El pasajero escribe un punto de referencia (y puede compartir su ubicación); el
              conductor lo ve en su lista de recogida, en la parada donde sube. Deja el recargo
              vacío para desactivarla.
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm action={setDoorPickup} hidden={hidden}>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Recargo por pasajero" htmlFor="doorPickupSurcharge">
                  <Input
                    id="doorPickupSurcharge"
                    name="doorPickupSurcharge"
                    inputMode="decimal"
                    placeholder="0.70"
                    defaultValue={route.doorPickupSurcharge ?? ''}
                    className="max-w-32"
                  />
                </Field>
                <SubmitButton variant="outline">Guardar</SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Salidas del conductor («Voy saliendo»)</CardTitle>
            <CardDescription>
              {route.driverDepartures
                ? 'Activadas: tus conductores publican desde su app una salida de hoy en esta ruta (hora y puestos libres) y quedan asignados a ella. Se vende con las tarifas de la ruta.'
                : 'Desactivadas: solo tu empresa crea los horarios de esta ruta.'}
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm
              action={setDriverDepartures}
              hidden={{ ...hidden, driverDepartures: route.driverDepartures ? 'false' : 'true' }}
            >
              <div>
                <SubmitButton variant="outline">
                  {route.driverDepartures
                    ? 'Desactivar'
                    : 'Permitir que mis conductores publiquen salidas'}
                </SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Mapa en tiempo real</CardTitle>
            <CardDescription>
              Los pasajeros ven por dónde viene el carro y cuántos puestos libres lleva. Solo se
              comparte la ubicación mientras el viaje está en curso (de «Marcar salida» a «Marcar
              llegada»): no se guarda historial y se borra al llegar. No se muestra el nombre ni la
              foto del conductor. La app del conductor debe estar abierta.
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm action={setLiveMap} hidden={hidden}>
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field label="Quién ve el mapa" htmlFor="liveMap">
                  <Select id="liveMap" name="liveMap" defaultValue={route.liveMap}>
                    {LIVE_MAP_VISIBILITIES.map((v) => (
                      <option key={v} value={v}>
                        {LIVE_MAP_LABELS[v]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Cómo comparte el conductor" htmlFor="liveSharing">
                  <Select id="liveSharing" name="liveSharing" defaultValue={route.liveSharing}>
                    {LIVE_SHARINGS.map((v) => (
                      <option key={v} value={v}>
                        {LIVE_SHARING_LABELS[v]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <SubmitButton variant="outline">Guardar</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <p className="text-sm text-muted-foreground">{LIVE_MAP_LABELS[route.liveMap]}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Trazado en el mapa</CardTitle>
            <CardDescription>
              La línea que sigue la ruta por la carretera. Los pasajeros la ven en el mapa del
              viaje; sin trazado se dibuja una línea recta entre paradas. Carga un archivo GPX o
              GeoJSON: puedes exportarlo de OpenStreetMap (openstreetmap.org → Exportar, o con
              herramientas como BRouter, GraphHopper o Google My Maps) o grabarlo con un GPS
              recorriendo la ruta. Máximo 3 MB; se simplifica solo.
            </CardDescription>
          </div>
          {geometry.points.length > 0 ? (
            <>
              <RouteTrackPreview points={geometry.points} />
              <p className="text-sm text-muted-foreground">
                {geometry.points.length} puntos · {geometry.lengthKm} km
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Esta ruta aún no tiene trazado.</p>
          )}
          {canManage ? (
            <>
              <ActionForm action={setRouteGeometry} hidden={hidden}>
                <div className="flex flex-wrap items-end gap-3">
                  <Field
                    label={
                      geometry.points.length > 0 ? 'Reemplazar trazado' : 'Archivo del trazado'
                    }
                    htmlFor="geometry-file"
                  >
                    <Input
                      id="geometry-file"
                      name="file"
                      type="file"
                      accept=".gpx,.geojson,.json,application/gpx+xml,application/geo+json,application/json"
                      required
                    />
                  </Field>
                  <SubmitButton variant="outline">Cargar</SubmitButton>
                </div>
              </ActionForm>
              {geometry.points.length > 0 ? (
                <ActionForm action={removeRouteGeometry} hidden={hidden}>
                  <SubmitButton
                    variant="outline"
                    confirm="Los mapas volverán a mostrar la línea recta entre paradas."
                  >
                    Quitar trazado
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Recorrido</CardTitle>
          <ol className="flex flex-col divide-y">
            {route.stops.map(({ stop, minutesFromOrigin }, index) => (
              <li key={stop.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <span className="text-muted-foreground">{index + 1}.</span> {stop.name} ·{' '}
                  {stop.city}, {stop.state}
                </span>
                <span className="text-muted-foreground">
                  {index === 0 ? 'Salida' : `+${formatDuration(minutesFromOrigin)}`}
                </span>
              </li>
            ))}
          </ol>
          {canManage ? (
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">Editar recorrido</summary>
              <p className="my-2 text-xs text-muted-foreground">
                Si quitas o reordenas paradas, se borran los precios que ya no correspondan.
              </p>
              <Suspense>
                <EditStops route={route} hidden={hidden} />
              </Suspense>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <Fares route={route} hidden={hidden} canManage={canManage} />
      <Schedules
        route={route}
        hidden={hidden}
        canManage={canManage}
        layouts={layouts}
        platform={organization.operatedByPlatform}
      />
      <Closures route={route} closures={closures} hidden={hidden} canManage={canManage} />
    </>
  );
}

function Publish({ route, hidden }: { route: Route; hidden: Record<string, string> }) {
  const active = route.status === 'active';
  // One form in a fixed position, so its confirmation survives the status change.
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardDescription>
          {active
            ? 'Publicada: sus horarios activos aparecen en la búsqueda de pasajeros.'
            : `${route.status === 'draft' ? 'Borrador' : 'Desactivada'}: los pasajeros aún no la ven. Para publicarla necesitas al menos un horario activo y el precio del origen al destino final. La organización debe estar aprobada.`}
        </CardDescription>
        <div className="flex flex-wrap items-start gap-2">
          <ActionForm
            action={changeRouteStatus}
            hidden={{ ...hidden, status: active ? 'inactive' : 'active' }}
          >
            <div>
              <SubmitButton
                confirm={
                  active ? 'Los pasajeros dejarán de ver y de poder reservar esta ruta.' : undefined
                }
                confirmTitle="¿Desactivar la ruta?"
                confirmLabel="Sí, desactivar"
                variant={active ? 'outline' : 'default'}
              >
                {active
                  ? 'Desactivar ruta'
                  : route.status === 'draft'
                    ? 'Publicar ruta'
                    : 'Reactivar ruta'}
              </SubmitButton>
            </div>
          </ActionForm>
          {route.status === 'draft' ? (
            <ActionForm action={deleteRoute} hidden={hidden}>
              <div>
                <SubmitButton
                  confirm="Se elimina el borrador de la ruta. No se puede deshacer."
                  confirmTitle="¿Eliminar el borrador?"
                  confirmLabel="Sí, eliminar"
                  variant="outline"
                >
                  Eliminar borrador
                </SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

async function EditStops({ route, hidden }: { route: Route; hidden: Record<string, string> }) {
  const catalog = await apiFetch<Stop[]>('/stops');
  // Keep the route's own stops selectable even if one was deactivated later.
  const known = new Set(catalog.map((s) => s.id));
  const stops = [...catalog, ...route.stops.map((s) => s.stop).filter((s) => !known.has(s.id))];
  return (
    <RouteEditor
      action={updateRoute}
      hidden={hidden}
      stops={stops}
      initial={{
        name: route.name,
        stops: route.stops.map((s) => ({
          stopId: s.stop.id,
          minutesFromOrigin: s.minutesFromOrigin,
        })),
      }}
      submitLabel="Guardar recorrido"
    />
  );
}

function Fares({
  route,
  hidden,
  canManage,
}: {
  route: Route;
  hidden: Record<string, string>;
  canManage: boolean;
}) {
  const pairs = route.stops.flatMap((from, i) =>
    route.stops.slice(i + 1).map((to) => ({ from: from.stop, to: to.stop })),
  );
  const fareFor = (fromId: string, toId: string) =>
    route.fares.find((f) => f.fromStopId === fromId && f.toStopId === toId);
  const officialFor = (fromId: string, toId: string) =>
    route.officialFares.find((f) => f.fromStopId === fromId && f.toStopId === toId);
  const aboveCount = route.officialFares.filter((f) => f.above).length;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Precios</CardTitle>
          <CardDescription>
            Precio por pasajero entre cada par de paradas. Deja vacío lo que no vendes.
          </CardDescription>
          {aboveCount ? (
            <p role="status" className="text-sm font-medium text-destructive">
              {aboveCount === 1
                ? 'Un precio está por encima de la tarifa oficial'
                : `${aboveCount} precios están por encima de la tarifa oficial`}
              : los pasajeros lo ven marcado y VTP lo sabe.
            </p>
          ) : null}
        </div>
        <ActionForm action={saveFares} hidden={hidden}>
          <DataTable
            caption="Precios entre paradas"
            rows={pairs}
            rowKey={({ from, to }) => `${from.id}:${to.id}`}
            columns={[
              { key: 'from', header: 'Desde', primary: true, cell: ({ from }) => from.city },
              { key: 'to', header: 'Hasta', primary: true, cell: ({ to }) => to.city },
              {
                key: 'price',
                header: 'Precio',
                cell: ({ from, to }) => {
                  const key = `${from.id}:${to.id}`;
                  const fare = fareFor(from.id, to.id);
                  return canManage ? (
                    <div className="flex max-w-56 gap-2">
                      <input type="hidden" name="pair" value={key} />
                      <Input
                        name={`amount:${key}`}
                        inputMode="decimal"
                        defaultValue={fare?.amount}
                        aria-label={`Precio de ${from.city} a ${to.city}`}
                        placeholder="—"
                      />
                      <Select
                        name={`currency:${key}`}
                        defaultValue={fare?.currency ?? 'USD'}
                        aria-label={`Moneda de ${from.city} a ${to.city}`}
                        className="w-24"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </Select>
                    </div>
                  ) : fare ? (
                    `${fare.amount} ${fare.currency}`
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  );
                },
              },
              {
                key: 'official',
                header: 'Tarifa oficial',
                cell: ({ from, to }) => {
                  const official = officialFor(from.id, to.id);
                  return official ? (
                    <span className={official.above ? 'font-medium text-destructive' : undefined}>
                      US$ {official.amount}
                      {official.above ? ' · tu precio la supera' : ''}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  );
                },
              },
            ]}
          />
          {canManage ? (
            <div>
              <SubmitButton>Guardar precios</SubmitButton>
            </div>
          ) : null}
        </ActionForm>
      </CardContent>
    </Card>
  );
}

function Schedules({
  route,
  hidden,
  canManage,
  layouts,
  platform,
}: {
  route: Route;
  hidden: Record<string, string>;
  canManage: boolean;
  layouts: SeatLayout[];
  /** The platform's own line: the only one that offers paid empty seats (ADR-220). */
  platform: boolean;
}) {
  const layoutName = (id: string | null) => layouts.find((l) => l.id === id)?.name;
  const arrival = route.stops.at(-1)!.minutesFromOrigin;
  const arrivalTime = (departure: string) => {
    const [h, m] = departure.split(':').map(Number);
    const total = h! * 60 + m! + arrival;
    const days = Math.floor(total / 1440);
    const rest = total % 1440;
    const time = `${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}`;
    return days ? `${time} (+${days} d)` : time;
  };
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Horarios</CardTitle>
          <CardDescription>Salidas desde el origen, en hora de Venezuela.</CardDescription>
        </div>
        {route.schedules.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay horarios.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {route.schedules.map((schedule) => (
              <li
                key={schedule.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">
                      {schedule.headwayMinutes
                        ? `Cada ${schedule.headwayMinutes} min, de ${schedule.departureTime} a ${schedule.lastDepartureTime}`
                        : `${schedule.departureTime} → ${arrivalTime(schedule.departureTime)}`}
                    </p>
                    {schedule.headwayMinutes ? <Badge>Boleto abierto</Badge> : null}
                    {schedule.minPassengers ? (
                      <Badge variant="teal">Sale con {schedule.minPassengers} pasajeros</Badge>
                    ) : null}
                    {schedule.allowEmptySeats ? (
                      <Badge variant="teal">Puestos vacíos pagables</Badge>
                    ) : null}
                    {schedule.publishedByDriver ? (
                      <Badge variant="outline">Publicada por el conductor</Badge>
                    ) : null}
                    <Badge variant="outline">{SERVICE_CLASS_LABELS[schedule.serviceClass]}</Badge>
                    {schedule.active ? null : <Badge variant="secondary">Inactivo</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {daysLabel(schedule.daysOfWeek)} · {schedule.seats} puestos
                    {schedule.headwayMinutes ? ' por unidad' : ''}
                    {schedule.seatLayoutId ? ` (${layoutName(schedule.seatLayoutId)})` : ''} · desde{' '}
                    {schedule.validFrom}
                    {schedule.validUntil ? ` hasta ${schedule.validUntil}` : ''}
                  </p>
                  <div className="mt-2 flex flex-col gap-2">
                    <AmenityBadges amenities={schedule.amenities} />
                    {canManage && route.mode !== 'motorcycle' ? (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground">
                          Comodidades que promete este servicio
                        </summary>
                        <ActionForm
                          action={setScheduleAmenities}
                          hidden={{ ...hidden, scheduleId: schedule.id }}
                          className="mt-2"
                        >
                          <AmenityFields
                            amenities={schedule.amenities}
                            legend={`Comodidades del horario de las ${schedule.departureTime}`}
                            hint="Lo que la línea promete en este servicio. El pasajero lo ve al buscar y al comprar; en su boleto verá lo que tiene la unidad asignada."
                          />
                          <div>
                            <SubmitButton size="sm" variant="outline">
                              Guardar comodidades
                            </SubmitButton>
                          </div>
                        </ActionForm>
                      </details>
                    ) : null}
                  </div>
                </div>
                {canManage ? (
                  <div className="flex gap-2">
                    {layouts.length ? (
                      <ActionForm
                        action={setScheduleLayout}
                        hidden={{ ...hidden, scheduleId: schedule.id }}
                        className="flex-row"
                      >
                        <Select
                          name="seatLayoutId"
                          defaultValue={schedule.seatLayoutId ?? ''}
                          aria-label={`Mapa de puestos de las ${schedule.departureTime}`}
                          className="w-56"
                        >
                          <LayoutOptions layouts={layouts} />
                        </Select>
                        <SubmitButton size="sm" variant="outline">
                          Asignar
                        </SubmitButton>
                      </ActionForm>
                    ) : null}
                    {schedule.headwayMinutes ? null : (
                      <ActionForm
                        action={setScheduleMinimum}
                        hidden={{ ...hidden, scheduleId: schedule.id }}
                        className="flex-row"
                      >
                        <Input
                          name="minPassengers"
                          type="number"
                          min={2}
                          max={schedule.seats}
                          defaultValue={schedule.minPassengers ?? ''}
                          placeholder="Mín."
                          aria-label={`Pasajeros mínimos para que salga el horario de las ${schedule.departureTime} (vacío: sale a la hora)`}
                          className="w-20"
                        />
                        <SubmitButton size="sm" variant="outline">
                          Mínimo
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {platform && !schedule.headwayMinutes && schedule.seats <= 8 ? (
                      <ActionForm
                        action={setScheduleEmptySeats}
                        hidden={{ ...hidden, scheduleId: schedule.id }}
                        className="flex-row items-center"
                      >
                        <label className="flex items-center gap-1 text-sm">
                          <input
                            type="checkbox"
                            name="allowEmptySeats"
                            defaultChecked={schedule.allowEmptySeats}
                          />
                          Puestos vacíos
                        </label>
                        <Input
                          name="emptySeatsPercent"
                          type="number"
                          min={50}
                          max={100}
                          defaultValue={schedule.emptySeatsPercent ?? ''}
                          placeholder="%"
                          aria-label={`Precio de cada puesto vacío del horario de las ${schedule.departureTime}, en % de la tarifa (vacío: el de la plataforma)`}
                          className="w-20"
                        />
                        <SubmitButton size="sm" variant="outline">
                          Guardar
                        </SubmitButton>
                      </ActionForm>
                    ) : null}
                    <ActionForm
                      action={setScheduleActive}
                      hidden={{
                        ...hidden,
                        scheduleId: schedule.id,
                        active: String(!schedule.active),
                      }}
                    >
                      <SubmitButton size="sm" variant="outline">
                        {schedule.active ? 'Pausar' : 'Activar'}
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm
                      action={deleteSchedule}
                      hidden={{ ...hidden, scheduleId: schedule.id }}
                    >
                      <SubmitButton
                        confirm="Se elimina este horario."
                        confirmTitle="¿Eliminar el horario?"
                        confirmLabel="Sí, eliminar"
                        size="sm"
                        variant="ghost"
                      >
                        Eliminar
                      </SubmitButton>
                    </ActionForm>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canManage ? (
          <AddSchedule
            hidden={hidden}
            layouts={layouts}
            motorcycle={route.mode === 'motorcycle'}
            platform={platform}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function LayoutOptions({ layouts }: { layouts: SeatLayout[] }) {
  return (
    <>
      <option value="">Sin mapa (solo cantidad)</option>
      {layouts.map((layout) => (
        <option key={layout.id} value={layout.id}>
          {layout.name} · {layout.capacity} puestos
        </option>
      ))}
    </>
  );
}

function AddSchedule({
  hidden,
  layouts,
  motorcycle,
  platform,
}: {
  hidden: Record<string, string>;
  layouts: SeatLayout[];
  platform: boolean;
  /** One passenger per motorcycle: no class, seat map or seat count to choose. */
  motorcycle: boolean;
}) {
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Agregar horario</summary>
      <ActionForm action={addSchedule} hidden={hidden} className="mt-3" resetOnSuccess>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Hora de salida" htmlFor="departureTime">
            <Input id="departureTime" name="departureTime" type="time" required />
          </Field>
          {motorcycle ? (
            <>
              <input type="hidden" name="serviceClass" value="standard" />
              <p className="self-end text-sm text-muted-foreground">
                Cada salida es una moto con un pasajero.
              </p>
            </>
          ) : (
            <>
              <Field label="Servicio" htmlFor="serviceClass">
                <Select id="serviceClass" name="serviceClass" defaultValue="standard">
                  {SERVICE_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {SERVICE_CLASS_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Mapa de puestos" htmlFor="seatLayoutId">
                <Select id="seatLayoutId" name="seatLayoutId" defaultValue={layouts[0]?.id ?? ''}>
                  <LayoutOptions layouts={layouts} />
                </Select>
              </Field>
              <Field label="Puestos" htmlFor="seats" hint="Solo si no eliges un mapa.">
                <Input id="seats" name="seats" type="number" min={1} max={100} />
              </Field>
              <Field
                label="Frecuencia en minutos (opcional)"
                htmlFor="headwayMinutes"
                hint="Urbano o suburbano: sale una unidad cada N minutos y se vende boleto abierto, sin puesto ni mapa."
              >
                <Input
                  id="headwayMinutes"
                  name="headwayMinutes"
                  type="number"
                  min={MIN_HEADWAY_MINUTES}
                  max={MAX_HEADWAY_MINUTES}
                />
              </Field>
              <Field label="Última salida" htmlFor="lastDepartureTime" hint="Solo con frecuencia.">
                <Input id="lastDepartureTime" name="lastDepartureTime" type="time" />
              </Field>
              <Field
                label="Sale cuando se llena (opcional)"
                htmlFor="minPassengers"
                hint="Pasajeros mínimos con pago confirmado para que salga (2 hasta los puestos). La hora es la más temprana; les avisamos cuando se llena. No va con frecuencia."
              >
                <Input id="minPassengers" name="minPassengers" type="number" min={2} max={100} />
              </Field>
              {platform ? (
                <Field
                  label="Puestos vacíos pagables (opcional)"
                  htmlFor="allowEmptySeats"
                  hint="El pasajero puede pagar los puestos libres para salir ya o viajar solo. Solo salida única de hasta 8 puestos. Precio por puesto vacío: % de la tarifa (50 a 100); vacío, el de la plataforma."
                >
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input id="allowEmptySeats" type="checkbox" name="allowEmptySeats" />
                      Permitir
                    </label>
                    <Input
                      name="emptySeatsPercent"
                      type="number"
                      min={50}
                      max={100}
                      placeholder="%"
                      aria-label="Precio de cada puesto vacío, en % de la tarifa"
                      className="w-24"
                    />
                  </div>
                </Field>
              ) : null}
            </>
          )}
          <Field label="Desde" htmlFor="validFrom">
            <Input id="validFrom" name="validFrom" type="date" required />
          </Field>
          <Field label="Hasta (opcional)" htmlFor="validUntil">
            <Input id="validUntil" name="validUntil" type="date" />
            <DateRangeGuard
              fromName="validFrom"
              toName="validUntil"
              message="La fecha final no puede ser anterior a la inicial."
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Días</legend>
          <div className="flex flex-wrap gap-3">
            {WEEK.map((day) => (
              <label key={day} className="flex items-center gap-1 text-sm">
                <input type="checkbox" name="day" value={day} defaultChecked />
                {DAY_OF_WEEK_LABELS[day]}
              </label>
            ))}
          </div>
        </fieldset>
        {motorcycle ? null : (
          <AmenityFields
            legend="Comodidades que promete este servicio (opcional)"
            hint="Lo que la línea promete en este horario. El pasajero lo ve al buscar y al comprar."
          />
        )}
        <div>
          <SubmitButton>Agregar horario</SubmitButton>
        </div>
      </ActionForm>
    </details>
  );
}

function Closures({
  route,
  closures,
  hidden,
  canManage,
}: {
  route: Route;
  closures: ScheduleClosure[];
  hidden: Record<string, string>;
  canManage: boolean;
}) {
  const scheduleLabel = (id: string | null) => {
    if (!id) return 'Todas las salidas';
    const schedule = route.schedules.find((s) => s.id === id);
    return schedule ? `Salida de las ${schedule.departureTime}` : 'Una salida';
  };
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Días sin servicio</CardTitle>
          <CardDescription>
            Feriados o salidas canceladas: ese día no se venden boletos, no aparece en la búsqueda
            ni en el feed de horarios. No se puede cerrar un día que ya tiene reservas; avisa
            primero a esos pasajeros con «Sin servicio» en Despacho.
          </CardDescription>
        </div>
        {closures.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay días sin servicio.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {closures.map((closure) => (
              <li
                key={closure.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
              >
                <span>
                  <strong>{closure.serviceDate}</strong> · {scheduleLabel(closure.scheduleId)} ·{' '}
                  {closure.reason}
                </span>
                {canManage ? (
                  <ActionForm action={removeClosure} hidden={{ ...hidden, closureId: closure.id }}>
                    <SubmitButton
                      confirm="Se quita este cierre y la ruta volverá a salir ese día."
                      confirmTitle="¿Quitar el cierre?"
                      confirmLabel="Sí, quitar"
                      size="sm"
                      variant="ghost"
                    >
                      Quitar
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canManage ? (
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Agregar día sin servicio
            </summary>
            <ActionForm action={addClosure} hidden={hidden} className="mt-3" resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Fecha" htmlFor="closureDate">
                  <Input id="closureDate" name="serviceDate" type="date" required />
                </Field>
                <Field label="Qué salidas" htmlFor="closureSchedule">
                  <Select id="closureSchedule" name="scheduleId" defaultValue="">
                    <option value="">Todas las salidas</option>
                    {route.schedules.map((schedule) => (
                      <option key={schedule.id} value={schedule.id}>
                        Solo las {schedule.departureTime}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Motivo" htmlFor="closureReason">
                  <Input
                    id="closureReason"
                    name="reason"
                    required
                    minLength={CLOSURE_REASON_MIN}
                    maxLength={CLOSURE_REASON_MAX}
                    placeholder="Feriado nacional"
                  />
                </Field>
              </div>
              <div>
                <SubmitButton>Guardar</SubmitButton>
              </div>
            </ActionForm>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
