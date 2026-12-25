import {
  localPhone,
  MAX_TAXI_PASSENGERS,
  networkClock,
  ON_DEMAND_MODES,
  TAXI_RIDE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  taxiRideRoute,
  vehicleName,
  type AssistedTaxiRide,
  type OperatingZone,
  type Stop,
  type TaxiTerminal,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Suspense } from 'react';
import { Car, CheckCircle2, Hourglass, XCircle } from 'lucide-react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { waitLabel } from '@/lib/admin-queues';
import { currentTime } from '@/lib/clock';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { customerWhatsappLink } from '@/lib/taxi-whatsapp';
import { requestTaxiForCustomer } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

/** A request still without a driver after this long is shown in red: call or ask a driver. */
const NO_DRIVER_MS = 10 * 60_000;

export const metadata: Metadata = { title: 'Taxis por WhatsApp' };

export default function AssistedTaxiPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AssistedTaxi />
    </Suspense>
  );
}

/** This site's address as the browser sees it, to build links staff paste on WhatsApp. */
async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto =
    h.get('x-forwarded-proto') ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}

async function AssistedTaxi() {
  await requirePlatformPermission('taxi.assist');
  const [terminals, rides, origin, zones] = await Promise.all([
    apiFetch<TaxiTerminal[]>('/taxi/terminals', { auth: false }),
    apiFetch<AssistedTaxiRide[]>('/admin/taxi-rides'),
    siteOrigin(),
    apiFetch<OperatingZone[]>('/zones', { auth: false }),
  ]);
  // Stretch rides go between two stops of one zone that sells (ADR-028).
  const selling = zones.filter((z) => z.status === 'active');
  const zoneStops = await Promise.all(
    selling.map((z) =>
      apiFetch<Stop[]>(`/stops?zoneId=${encodeURIComponent(z.id)}`, { auth: false }),
    ),
  );
  const stopGroups = selling
    .map((z, i) => ({ zone: z, stops: zoneStops[i]! }))
    .filter((g) => g.stops.length >= 2);
  const stopOptions = stopGroups.map(({ zone, stops }) => (
    <optgroup key={zone.id} label={zone.name}>
      {stops.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </optgroup>
  ));
  const now = currentTime();
  const isActive = (r: AssistedTaxiRide) =>
    ['requested', 'accepted', 'in_progress'].includes(r.ride.status);
  const open = rides.some(isActive);
  const waiting = rides
    .filter((r) => r.ride.status === 'requested')
    .sort((x, y) => Date.parse(x.ride.requestedAt) - Date.parse(y.ride.requestedAt));
  const underway = rides.filter(
    (r) => r.ride.status === 'accepted' || r.ride.status === 'in_progress',
  );
  const finished = rides.filter((r) => r.ride.status === 'completed').length;
  const lost = rides.filter(
    (r) => r.ride.status === 'cancelled' || r.ride.status === 'expired',
  ).length;
  // What needs someone now goes first (the one waiting longest on top), then the rest by time.
  const ordered = [
    ...waiting,
    ...underway.sort((x, y) => Date.parse(y.ride.requestedAt) - Date.parse(x.ride.requestedAt)),
    ...rides
      .filter((r) => !isActive(r))
      .sort((x, y) => Date.parse(y.ride.requestedAt) - Date.parse(x.ride.requestedAt)),
  ];

  return (
    <>
      {open ? <AutoRefresh seconds={20} /> : null}
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Taxis y mototaxis por WhatsApp</PageTitle>
        <p className="text-sm text-muted-foreground">
          Para quien escribe al WhatsApp (opción 2 del menú) y no usa la app: copia aquí lo que te
          dijo y los conductores lo ven en su app, igual que un pedido normal. Luego mándale el
          enlace de seguimiento con el botón verde; ahí ve la placa y la tarifa, puede cancelar y
          calificar sin cuenta. Por tramo, el precio es la tarifa fija de la línea.
        </p>
      </div>

      <PortalStats>
        <PortalStat
          icon={Hourglass}
          tint="amber"
          label="Sin conductor"
          value={waiting.length}
          tone={
            waiting.some((r) => now - Date.parse(r.ride.requestedAt) >= NO_DRIVER_MS)
              ? 'warning'
              : 'default'
          }
          note={
            waiting.length
              ? `El que más espera: ${waitLabel(waiting[0]!.ride.requestedAt, now)}`
              : 'Ninguno esperando'
          }
        />
        <PortalStat icon={Car} tint="blue" label="En camino o en viaje" value={underway.length} />
        <PortalStat icon={CheckCircle2} tint="green" label="Completados (48 h)" value={finished} />
        <PortalStat icon={XCircle} tint="amber" label="Cancelados o vencidos (48 h)" value={lost} />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Nuevo pedido</CardTitle>
          {terminals.length === 0 && stopGroups.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía ninguna línea atiende un terminal ni hay zonas con paradas a la venta.
            </p>
          ) : (
            <ActionForm action={requestTaxiForCustomer} resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nombre del cliente" htmlFor="customerName">
                  <Input
                    id="customerName"
                    name="customerName"
                    required
                    minLength={2}
                    maxLength={80}
                  />
                </Field>
                <Field label="Teléfono (WhatsApp)" htmlFor="customerPhone">
                  <Input
                    id="customerPhone"
                    name="customerPhone"
                    maxLength={20}
                    minLength={7}
                    required
                    placeholder="0414-1234567"
                    inputMode="tel"
                  />
                </Field>
                <Field label="Viaje" htmlFor="trip">
                  <Select
                    id="trip"
                    name="trip"
                    defaultValue={stopGroups.length > 0 ? 'stretch' : 'from_terminal'}
                  >
                    {stopGroups.length > 0 ? (
                      <option value="stretch">Taxi o moto entre dos paradas (tarifa fija)</option>
                    ) : null}
                    {terminals.length > 0 ? (
                      <>
                        <option value="from_terminal">Taxi desde un terminal</option>
                        <option value="to_terminal">Taxi hacia un terminal</option>
                      </>
                    ) : null}
                  </Select>
                </Field>
                <Field label="Pasajeros (la moto lleva a 1)" htmlFor="passengers">
                  <Input
                    id="passengers"
                    name="passengers"
                    type="number"
                    min={1}
                    max={MAX_TAXI_PASSENGERS}
                    defaultValue={1}
                    required
                  />
                </Field>
              </div>
              {stopGroups.length > 0 ? (
                <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
                  <legend className="px-1 text-sm text-muted-foreground">Entre dos paradas</legend>
                  <Field label="Desde" htmlFor="fromStopId">
                    <Select id="fromStopId" name="fromStopId">
                      {stopOptions}
                    </Select>
                  </Field>
                  <Field label="Hasta" htmlFor="toStopId">
                    <Select id="toStopId" name="toStopId">
                      {stopOptions}
                    </Select>
                  </Field>
                  <Field label="Vehículo" htmlFor="mode">
                    <Select id="mode" name="mode" defaultValue="motorcycle">
                      {ON_DEMAND_MODES.map((m) => (
                        <option key={m} value={m}>
                          {TRANSPORT_MODE_LABELS[m]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </fieldset>
              ) : null}
              {terminals.length > 0 ? (
                <fieldset className="grid gap-3 rounded-md border p-3">
                  <legend className="px-1 text-sm text-muted-foreground">
                    Desde o hacia un terminal
                  </legend>
                  <Field label="Terminal" htmlFor="terminalStopId">
                    <Select id="terminalStopId" name="terminalStopId">
                      {terminals.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} · {t.city}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </fieldset>
              ) : null}
              <Field
                label="Dirección (dónde lo buscan; si sale del terminal, a dónde va)"
                htmlFor="address"
              >
                <Input
                  id="address"
                  name="address"
                  required
                  minLength={5}
                  maxLength={200}
                  placeholder="Calle, sector y un punto de referencia"
                />
              </Field>
              <Field label="Notas para el conductor (opcional)" htmlFor="notes">
                <Textarea id="notes" name="notes" maxLength={200} rows={2} />
              </Field>
              <div>
                <SubmitButton>Pedir</SubmitButton>
              </div>
            </ActionForm>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Últimas 48 horas</CardTitle>
            <CardDescription>
              El botón de WhatsApp abre el chat con el mensaje que toca según cómo va el viaje: el
              enlace al pedirlo, la placa cuando un conductor lo toma, la calificación al final.
            </CardDescription>
          </div>
          {rides.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún pedido por WhatsApp todavía.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {ordered.map((assisted) => {
                const { ride, customer } = assisted;
                const url = `${origin}/es${assisted.trackingPath}`;
                const link = customerWhatsappLink(assisted, url);
                return (
                  <li
                    key={ride.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">
                          {customer.name} ·{' '}
                          <a href={`tel:${customer.phone}`} className="underline">
                            {localPhone(customer.phone)}
                          </a>
                        </span>
                        <Badge
                          variant={
                            ride.status === 'cancelled' || ride.status === 'expired'
                              ? 'destructive'
                              : ride.status === 'completed'
                                ? 'secondary'
                                : 'success'
                          }
                        >
                          {TAXI_RIDE_STATUS_LABELS[ride.status]}
                        </Badge>
                      </div>
                      <p className="text-sm">
                        {TRANSPORT_MODE_LABELS[ride.mode]} · {taxiRideRoute(ride)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Pedido a las {networkClock(ride.requestedAt)}
                        {ride.status === 'requested' ? (
                          <span
                            className={
                              now - Date.parse(ride.requestedAt) >= NO_DRIVER_MS
                                ? 'font-medium text-destructive'
                                : undefined
                            }
                          >
                            {' '}
                            · sin conductor hace {waitLabel(ride.requestedAt, now)}
                          </span>
                        ) : null}
                        {ride.vehicle ? ` · ${vehicleName(ride.vehicle)}` : ''}
                        {ride.driver?.firstName ? ` · ${ride.driver.firstName}` : ''}
                        {ride.driver?.phone ? ` (${localPhone(ride.driver.phone)})` : ''}
                        {ride.rating ? ` · ${'★'.repeat(ride.rating)} ${ride.rating}/5` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 text-sm">
                      {link ? (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md bg-green-600 px-3 py-1.5 font-medium text-white hover:bg-green-700"
                        >
                          Escribirle por WhatsApp
                        </a>
                      ) : null}
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline"
                      >
                        Ver lo que ve el cliente
                      </a>
                    </div>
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
