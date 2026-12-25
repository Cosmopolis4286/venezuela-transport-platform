'use client';

import {
  TAXI_DIRECTION_LABELS,
  TAXI_RIDE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  formatMoney,
  localPhone,
  networkClock,
  vehicleName,
  type TaxiDispatchBoard,
  type TaxiRequest,
} from '@vtp/shared-types';
import { CarTaxiFront, ClipboardList, Navigation, Pause, Play, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { assignTaxiRide, releaseTaxiRide } from './actions';

const POLL_MS = 10_000;
/** In a hidden tab it still refreshes, slower, so the tab title keeps counting. */
const HIDDEN_POLL_MS = 60_000;
/** Older than this the figures are no longer «live»: the person is told. */
const STALE_S = 30;

interface BoardState {
  board: TaxiDispatchBoard;
  /** When the figures shown were read (ms). */
  at: number;
  paused: boolean;
  togglePause: () => void;
  /** The last refresh failed (no signal, or the session ended). */
  failed: boolean;
  /** The last thing worth announcing to a screen reader. */
  announcement: string;
  organizationId: string;
}

const BoardContext = createContext<BoardState | null>(null);
const useBoard = () => {
  const value = useContext(BoardContext);
  if (!value) throw new Error('useBoard needs a BoardProvider');
  return value;
};

/**
 * Holds the dispatchers' board and refreshes only it every few seconds (a JSON route), not the
 * whole page: the fares and the rest do not move. A server render (after an action) carries a
 * newer `renderedAt` and wins over what was polled before it. The person can pause the updates;
 * new requests are announced to screen readers and counted in the tab title.
 */
export function BoardProvider({
  initial,
  renderedAt,
  organizationId,
  children,
}: {
  initial: TaxiDispatchBoard;
  renderedAt: string;
  organizationId: string;
  children: React.ReactNode;
}) {
  const [fetched, setFetched] = useState<{ board: TaxiDispatchBoard; at: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const lastPoll = useRef(0);
  const [announcement, setAnnouncement] = useState('');
  const seen = useRef(new Set(initial.requests.map((r) => r.id)));
  const renderedMs = Date.parse(renderedAt);
  // After an action the server render brings its own requests: they are not «new» either.
  useEffect(() => {
    for (const r of initial.requests) seen.current.add(r.id);
  }, [initial]);
  const current = fetched && fetched.at > renderedMs ? fetched : { board: initial, at: renderedMs };

  useEffect(() => {
    if (paused) return;
    let alive = true;
    const poll = async () => {
      const hidden = document.visibilityState !== 'visible';
      if (hidden && Date.now() - lastPoll.current < HIDDEN_POLL_MS) return;
      lastPoll.current = Date.now();
      try {
        const response = await fetch(`/portal/organizations/${organizationId}/taxi/board`, {
          cache: 'no-store',
        });
        if (!alive) return;
        if (response.status === 401) {
          router.push('/login?expired=1');
          return;
        }
        if (!response.ok) {
          setFailed(true);
          return;
        }
        setFailed(false);
        const board = (await response.json()) as TaxiDispatchBoard;
        const fresh = board.requests.filter((r) => !seen.current.has(r.id));
        for (const r of board.requests) seen.current.add(r.id);
        if (fresh.length) {
          setAnnouncement(
            // The time makes two equal messages in a row different, so both are read out.
            `${
              fresh.length === 1
                ? `Nueva solicitud: ${route(fresh[0]!)}`
                : `${fresh.length} solicitudes nuevas`
            } (${networkClock(new Date().toISOString())})`,
          );
        }
        setFetched({ board, at: Date.now() });
      } catch {
        // Without signal the board keeps what it had; the freshness line says it is old.
        if (alive) setFailed(true);
      }
    };
    const timer = setInterval(() => void poll(), POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [paused, organizationId, router]);

  // The tab shows how many requests wait, so a dispatcher on another tab notices.
  const open = current.board.requests.length;
  useEffect(() => {
    const original = document.title.replace(/^\(\d+\) /, '');
    document.title = open > 0 ? `(${open}) ${original}` : original;
    return () => {
      document.title = original;
    };
  }, [open]);

  const value: BoardState = {
    board: current.board,
    at: current.at,
    paused,
    togglePause: () => setPaused((p) => !p),
    failed,
    announcement,
    organizationId,
  };
  return <BoardContext value={value}>{children}</BoardContext>;
}

/**
 * A typo like 800 for 8,00 passes the field's pattern: with at least three rides in the same
 * currency, a fare over three times their median asks for confirmation.
 */
function oddFare(form: HTMLFormElement, rides: TaxiDispatchBoard['rides']): string | null {
  const data = new FormData(form);
  const amount = Number(String(data.get('fareAmount') ?? '').replace(',', '.'));
  const currency = String(data.get('fareCurrency') ?? '');
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const same = rides
    .filter((r) => r.fare.currency === currency)
    .map((r) => Number(r.fare.amount))
    .sort((a, b) => a - b);
  if (same.length < 3) return null;
  const median = same[Math.floor(same.length / 2)]!;
  return amount > median * 3
    ? `La tarifa ${amount} es más de 3 veces lo habitual de la línea (${median}). ¿Es correcta?`
    : null;
}

const person = (p: { firstName: string | null; lastName: string | null }) =>
  [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Sin nombre';

/** Terminal rides by direction; stretch rides (ADR-028) by their stops and pickup address. */
const route = (
  ride: Pick<TaxiRequest, 'kind' | 'direction' | 'terminal' | 'from' | 'to' | 'address'>,
) =>
  ride.kind === 'stretch' || !ride.terminal
    ? `${ride.from?.city} → ${ride.to?.city} · buscar en ${ride.address}`
    : ride.direction === 'from_terminal'
      ? `${ride.terminal.name} → ${ride.address}`
      : `${ride.address} → ${ride.terminal.name}`;

/** "Desde el terminal", or "Moto · para el 12/11 06:30" / "Taxi · ahora". */
const what = (ride: Pick<TaxiRequest, 'kind' | 'direction' | 'mode' | 'scheduledFor'>) =>
  ride.kind === 'stretch' || !ride.direction
    ? `${TRANSPORT_MODE_LABELS[ride.mode]} · ${
        ride.scheduledFor
          ? `para el ${new Date(ride.scheduledFor).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', timeZone: 'America/Caracas' })} ${networkClock(ride.scheduledFor)}`
          : 'ahora'
      }`
    : TAXI_DIRECTION_LABELS[ride.direction];

/** Whole minutes a request has been waiting for a driver. */
const waitedMinutes = (requestedAt: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(requestedAt)) / 60_000));

/** A request nobody took after this many minutes is flagged: the passenger is still waiting. */
const SLOW_REQUEST_MINUTES = 5;

/** The four figures above the page. */
export function BoardStats() {
  const { board, at } = useBoard();
  const onTheWay = board.rides.filter((r) => r.status === 'accepted' || r.status === 'in_progress');
  const longest = board.requests.reduce(
    (max, r) => Math.max(max, waitedMinutes(r.requestedAt, at)),
    0,
  );
  const online = board.drivers.filter((d) => d.online).length;
  return (
    <PortalStats>
      <PortalStat
        icon={ClipboardList}
        tint="amber"
        label="Solicitudes abiertas"
        value={board.requests.length}
        note={board.requests.length ? `la más antigua espera ${longest} min` : undefined}
        tone={board.requests.length ? 'warning' : 'default'}
      />
      <PortalStat
        icon={Navigation}
        tint="teal"
        label="En curso ahora"
        value={onTheWay.length}
        note={onTheWay.length ? 'camino al pasajero o en viaje' : undefined}
      />
      <PortalStat
        icon={CarTaxiFront}
        tint="blue"
        label="Viajes de la línea"
        value={board.rides.length}
        note="en las últimas 24 horas"
      />
      <PortalStat
        icon={Users}
        tint="green"
        label="Conductores en línea"
        value={`${online} de ${board.drivers.length}`}
        note={board.requests.length > 0 && online === 0 ? 'nadie verá las solicitudes' : undefined}
      />
    </PortalStats>
  );
}

/**
 * «Actualizado hace N s», ticking on its own so only this line re-renders every second, and an
 * alert when the figures are old (no signal or the session ended) so nobody trusts a stale board.
 */
function Freshness() {
  const { at, paused, failed } = useBoard();
  const [now, setNow] = useState(at);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const age = Math.max(0, Math.round((now - at) / 1000));
  if (paused) return <span>Actualización en pausa.</span>;
  if (failed && age > STALE_S) {
    return (
      <span role="alert" className="font-medium text-destructive">
        Sin conexión o la sesión venció: estos datos tienen {age} s. Recarga la página.
      </span>
    );
  }
  return <span>Actualizado hace {age} s.</span>;
}

/** Open requests and the line's rides, with the pause control and what screen readers hear. */
export function BoardPanel() {
  const board = useBoard();
  const { board: data, organizationId } = board;
  const hidden = { organizationId };
  const online = data.drivers.filter((d) => d.online).length;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <Freshness />
        <Button type="button" variant="outline" size="sm" onClick={board.togglePause}>
          {board.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          {board.paused ? 'Reanudar actualización' : 'Pausar actualización'}
        </Button>
      </div>
      {/* Heard, not seen: a new request or the figures changing. */}
      <div role="status" aria-live="polite" className="sr-only">
        {board.announcement}
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <p id="fare-format-hint" className="sr-only">
            La tarifa lleva solo números, hasta dos decimales. Ejemplo: 4,00.
          </p>
          <div className="flex flex-col gap-1">
            <CardTitle>Solicitudes ({data.requests.length})</CardTitle>
            <CardDescription>
              Se actualiza sola cada 10 segundos. Asigna un conductor libre y un vehículo, con la
              tarifa acordada. Conductores en línea ahora: {online} de {data.drivers.length} (solo
              ellos ven las solicitudes en su app).
            </CardDescription>
          </div>
          {data.requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay solicitudes abiertas.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.requests.map((request) => (
                <li key={request.id} className="flex flex-col gap-3 py-3">
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {route(request)}
                      {waitedMinutes(request.requestedAt, board.at) >= SLOW_REQUEST_MINUTES ? (
                        <Badge variant="warning">
                          Espera hace {waitedMinutes(request.requestedAt, board.at)} min
                        </Badge>
                      ) : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {what(request)}
                      {request.paidWithPack ? ' · pagado con paquete' : ''} · {request.passengers}{' '}
                      {request.passengers === 1 ? 'pasajero' : 'pasajeros'} · pedido a las{' '}
                      {networkClock(request.requestedAt)} · vence a las{' '}
                      {networkClock(request.expiresAt)}
                      {request.notes ? ` · ${request.notes}` : ''}
                    </p>
                    {request.feesDue.length ? (
                      <p className="text-sm text-amber-700 dark:text-amber-400">
                        El conductor cobra además{' '}
                        {request.feesDue.map((f) => formatMoney(f.amount, f.currency)).join(' + ')}{' '}
                        de una cancelación anterior del pasajero (en efectivo).
                      </p>
                    ) : null}
                  </div>
                  <ActionForm action={assignTaxiRide} hidden={{ ...hidden, rideId: request.id }}>
                    <fieldset className="grid min-w-0 items-end gap-3 lg:grid-cols-[1fr_1fr_8rem_6rem_auto]">
                      <legend className="sr-only">Asignar la solicitud {route(request)}</legend>
                      <Field label="Conductor" htmlFor={`driver-${request.id}`}>
                        <Select id={`driver-${request.id}`} name="driverUserId" required>
                          {[...data.drivers]
                            // Free and online first: the likely choice is the first one.
                            .sort(
                              (a, b) =>
                                Number(a.busy) - Number(b.busy) ||
                                Number(b.online) - Number(a.online),
                            )
                            .map((driver) => (
                              <option
                                key={driver.userId}
                                value={driver.userId}
                                disabled={driver.busy}
                              >
                                {person(driver)}
                                {driver.busy
                                  ? ' (en un viaje)'
                                  : driver.online
                                    ? ' (en línea)'
                                    : ' (desconectado)'}
                              </option>
                            ))}
                        </Select>
                      </Field>
                      <Field label="Vehículo" htmlFor={`vehicle-${request.id}`}>
                        <Select id={`vehicle-${request.id}`} name="vehicleId" required>
                          {[...data.vehicles]
                            .sort((a, b) => Number(a.busy) - Number(b.busy))
                            .map((vehicle) => (
                              <option key={vehicle.id} value={vehicle.id} disabled={vehicle.busy}>
                                {vehicleName(vehicle)}
                                {vehicle.busy ? ' (en un viaje)' : ''}
                              </option>
                            ))}
                        </Select>
                      </Field>
                      {request.kind === 'stretch' ? (
                        <p className="col-span-2 text-sm text-muted-foreground">
                          Tarifa fija de la línea para el tramo.
                        </p>
                      ) : (
                        <>
                          <Field label="Tarifa" htmlFor={`fare-${request.id}`}>
                            <Input
                              id={`fare-${request.id}`}
                              name="fareAmount"
                              inputMode="decimal"
                              required
                              placeholder="8,00"
                              pattern="\d{1,9}([.,]\d{1,2})?"
                              aria-describedby="fare-format-hint"
                              title="Solo números, hasta dos decimales. Ejemplo: 4,00"
                            />
                          </Field>
                          <Field label="Moneda" htmlFor={`currency-${request.id}`}>
                            <Select id={`currency-${request.id}`} name="fareCurrency">
                              <option value="USD">US$</option>
                              <option value="VES">Bs.</option>
                            </Select>
                          </Field>
                        </>
                      )}
                      <SubmitButton size="sm" confirm={(form) => oddFare(form, data.rides)}>
                        Asignar
                      </SubmitButton>
                    </fieldset>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          {data.drivers.length === 0 || data.vehicles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Para asignar necesitas conductores (rol Conductor) y{' '}
              <Link href={`/portal/organizations/${organizationId}/vehicles`} className="underline">
                vehículos
              </Link>
              .
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Viajes de la línea ({data.rides.length})</CardTitle>
          {data.rides.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ningún viaje en curso ni en las últimas 24 horas.
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.rides.map((ride) => (
                <li
                  key={ride.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{route(ride)}</span>
                      <Badge
                        variant={
                          ride.status === 'completed'
                            ? 'secondary'
                            : ride.status === 'cancelled'
                              ? 'destructive'
                              : 'success'
                        }
                      >
                        {TAXI_RIDE_STATUS_LABELS[ride.status]}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {person(ride.driver)} · {vehicleName(ride.vehicle)} ·{' '}
                      {formatMoney(ride.fare.amount, ride.fare.currency)}
                      {ride.feesDue.length
                        ? ` + tasa de cancelación ${ride.feesDue
                            .map((f) => formatMoney(f.amount, f.currency))
                            .join(' + ')}`
                        : ''}{' '}
                      · pasajero {person(ride.passenger)}
                      {ride.passenger.phone ? ` (${localPhone(ride.passenger.phone)})` : ''} ·
                      tomado a las {networkClock(ride.acceptedAt)}
                      {ride.rating ? ` · ${'★'.repeat(ride.rating)} ${ride.rating}/5` : ''}
                      {ride.ratingComment ? ` «${ride.ratingComment}»` : ''}
                    </p>
                  </div>
                  {ride.status === 'accepted' ? (
                    <ActionForm action={releaseTaxiRide} hidden={{ ...hidden, rideId: ride.id }}>
                      <SubmitButton
                        size="sm"
                        variant="outline"
                        confirm="¿Liberar este viaje? El conductor lo pierde y la solicitud vuelve a la lista."
                      >
                        Liberar
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
