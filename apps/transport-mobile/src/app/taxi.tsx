import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Heading,
  PageTitle,
  LiveMap,
  Notice,
  Screen,
  Segmented,
  sendSosWithRetry,
  useApi,
  useAuth,
  useEventStream,
  usePolling,
  userMessage,
} from '@vtp/mobile-core';
import {
  DRIVER_RATING_MIN_COUNT,
  DRIVER_RATING_WARN_BELOW,
  EMERGENCY_PHONE,
  TAXI_RIDE_STATUS_LABELS,
  formatMoney,
  localPhone,
  vehicleName,
  type Currency,
  type DriverTaxiBoard,
  type OperatorTaxiRide,
  type TaxiRequest,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Alert, Linking, RefreshControl } from 'react-native';
import { AnnounceCard } from '@/components/announce-card';
import { RatePassengerCard } from '@/components/rate-passenger-card';
import { RouteLine } from '@/components/trip-timeline';
import { feedback } from '@/lib/feedback';
import { parseFare, requestSummary, rideEnds, feesNotice } from '@/lib/taxi-board';
import { useDriverLocation } from '@/lib/use-driver-location';
import { useOwnPosition } from '@/lib/use-own-position';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * New requests and the current ride's status are reloaded this often while there is no live
 * connection; with it open (ADR-298) the server says when the board changed and this is a safety net.
 */
const POLL_MS = 5000;
const STREAM_POLL_MS = 60_000;
const CURRENCY_OPTIONS = [
  { value: 'USD', label: 'US$' },
  { value: 'VES', label: 'Bs.' },
] as const satisfies readonly { value: Currency; label: string }[];

/** Taxi drivers: take a request at the terminal, then pick up and drop off the passenger. */
export default function TaxiScreen() {
  const { api } = useAuth();
  const board = useApi<DriverTaxiBoard>('/me/taxi');
  const { reload } = board;
  useRefreshOnFocus(reload, 0);
  const [taking, setTaking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickupCode, setPickupCode] = useState('');
  // The ride just finished, to rate its passenger (ADR-073).
  const [finished, setFinished] = useState<OperatorTaxiRide | null>(null);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Pause polling while the driver is filling in the fare, with the app in the background or
  // with another screen on top (it kept asking every 5 seconds, using data and battery).
  const streaming = useEventStream('/me/taxi/stream', (event) => {
    const kind = (event.data as { kind?: string } | null)?.kind;
    if (kind === 'ready' || kind === 'changed') void reload();
  });
  usePolling(reload, streaming ? STREAM_POLL_MS : POLL_MS, !taking);

  const run = async <T,>(action: () => Promise<T>, success: string): Promise<T | undefined> => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      setMessage({ tone: 'success', text: success });
      feedback('success');
      setTaking(null);
      return result;
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
      feedback('error');
      return undefined;
    } finally {
      setBusy(false);
      await reload();
    }
  };

  const step = (
    ride: OperatorTaxiRide,
    name: 'pickup' | 'complete' | 'release' | 'no-show',
    text: string,
    body?: { feesCollected: boolean } | { pickupCode: string },
  ) =>
    run(
      () =>
        api.request<OperatorTaxiRide>(`/me/taxi/rides/${ride.id}/${name}`, {
          method: 'POST',
          ...(body ? { body } : {}),
        }),
      text,
    );

  const data = board.data;
  const current = data?.current;
  // While online, the phone shares its location: nearby requests come first (ADR-041).
  const location = useDriverLocation(!!data?.online);
  // The map of the ride: the driver (this phone) and the passenger, while the ride is going on.
  const me = useOwnPosition(current?.status === 'accepted' || current?.status === 'in_progress');

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={board.loading} onRefresh={() => void reload()} />}
    >
      {board.error ? <Banner tone="error">{board.error.userMessage}</Banner> : null}
      <Notice message={message} />
      {data?.suspension ? (
        // Suspended for low ratings (ADR-044): no lines to drive for until the team reviews it.
        <Banner tone="error">
          Tu cuenta de conductor está suspendida porque tu calificación promedio bajó
          {data.suspension.average !== null
            ? ` a ${data.suspension.average.toLocaleString('es-VE')}`
            : ''}
          . VTP revisa tu caso y te escribirá; mientras tanto no puedes conectarte.
        </Banner>
      ) : null}
      {data && data.rating.count > 0 ? (
        <Body muted>
          Tu calificación: {data.rating.average?.toLocaleString('es-VE')} ★ (últimos{' '}
          {data.rating.count} viajes calificados)
          {data.rating.count >= DRIVER_RATING_MIN_COUNT &&
          (data.rating.average ?? 5) < DRIVER_RATING_WARN_BELOW
            ? '. Está bajando: cuida la puntualidad, el trato y la conducción.'
            : ''}
        </Body>
      ) : null}
      {finished ? <RatePassengerCard ride={finished} onDone={() => setFinished(null)} /> : null}
      {data && data.lines.length > 0 ? (
        // "En línea" / "Desconectado": only online drivers see, take and hear about requests.
        <Card>
          <Badge
            label={data.online ? 'En línea' : 'Desconectado'}
            tone={data.online ? 'success' : 'neutral'}
          />
          <Body muted>
            {data.online
              ? 'Recibes solicitudes y avisos. Si cierras la app un rato, te desconectamos solos.'
              : 'No recibes solicitudes ni avisos. Conéctate cuando estés listo para trabajar.'}
          </Body>
          {data.online && (location === 'denied' || location === 'unavailable') ? (
            <Banner tone="warning">
              Activa la ubicación para recibir primero los viajes cercanos. Sin ella, solo ves las
              solicitudes que nadie cerca tomó.
            </Banner>
          ) : null}
          <Button
            title={data.online ? 'Desconectarme' : 'Conectarme'}
            variant={data.online ? 'secondary' : 'primary'}
            loading={busy}
            onPress={() =>
              void run(
                () =>
                  api.request('/me/taxi/availability', {
                    method: 'PUT',
                    body: { online: !data.online },
                  }),
                data.online ? 'Te desconectaste.' : 'Estás en línea: te llegarán las solicitudes.',
              )
            }
          />
        </Card>
      ) : null}
      {data && !data.suspension && data.lines.length ? <AnnounceCard /> : null}
      {current ? (
        <>
          <Heading>Tu viaje</Heading>
          <Card>
            <Badge label={TAXI_RIDE_STATUS_LABELS[current.status]} tone="success" />
            <RouteLine {...rideEnds(current)} />
            <Body>
              {[current.passenger.firstName, current.passenger.lastName]
                .filter(Boolean)
                .join(' ') || 'Pasajero'}
              {current.passenger.phone ? ` · ${localPhone(current.passenger.phone)}` : ''}
            </Body>
            {current.passengerLocation ? (
              <>
                <LiveMap
                  label="Mapa del viaje"
                  centerLabel="Centrar el mapa"
                  height={220}
                  markers={[
                    ...(me ? [{ id: 'me', ...me, title: 'Tú' }] : []),
                    {
                      id: 'passenger',
                      ...current.passengerLocation,
                      title: 'Pasajero',
                      pin: '#16a34a',
                    },
                  ]}
                />
                <Button
                  title="Cómo llegar"
                  variant="secondary"
                  onPress={() => {
                    const { latitude, longitude } = current.passengerLocation!;
                    void Linking.openURL(
                      `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`,
                    );
                  }}
                />
              </>
            ) : null}
            <Body muted>
              {current.passengers} {current.passengers === 1 ? 'pasajero' : 'pasajeros'}
              {current.notes ? ` · ${current.notes}` : ''}
            </Body>
            <Body muted>
              {vehicleName(current.vehicle)} · Tarifa{' '}
              {formatMoney(current.fare.amount, current.fare.currency)}
            </Body>
            {feesNotice(current.feesDue) ? (
              <Banner tone="warning">{feesNotice(current.feesDue)}</Banner>
            ) : null}
            {current.paidWithPack ? (
              <Banner tone="info">
                Pagado con paquete de viajes: no le cobres al pasajero. La plataforma le paga la
                tarifa a tu línea.
              </Banner>
            ) : null}
            {current.status === 'accepted' ? (
              <>
                {/* Paid with a pack: the passenger tells the code shown in their app. */}
                {current.paidWithPack ? (
                  <Field
                    label="Código del pasajero"
                    placeholder="4 dígitos de su app"
                    value={pickupCode}
                    onChangeText={setPickupCode}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                ) : null}
                <Button
                  title="Pasajero a bordo"
                  loading={busy}
                  disabled={current.paidWithPack && !/^\d{4}$/.test(pickupCode)}
                  onPress={() =>
                    void step(
                      current,
                      'pickup',
                      'Buen viaje.',
                      current.paidWithPack ? { pickupCode } : undefined,
                    )
                  }
                />
                <Button
                  variant="secondary"
                  title="El pasajero no llegó"
                  disabled={busy}
                  onPress={() =>
                    void step(
                      current,
                      'no-show',
                      'Viaje cancelado: el pasajero deberá pagar la tasa de cancelación.',
                    )
                  }
                />
                <Body muted>Disponible después de esperar 10 minutos en el punto de recogida.</Body>
                <Button
                  variant="secondary"
                  title="No puedo hacer este viaje"
                  disabled={busy}
                  onPress={() =>
                    void step(current, 'release', 'Liberaste el viaje; otro taxi lo puede tomar.')
                  }
                />
                <Body muted>
                  Pasados los primeros 3 minutos, liberar un viaje cuenta como cancelación tardía:
                  en la línea de independientes se descuenta el 25 % de la tarifa y, con 3 en 24
                  horas, no podrás tomar viajes por un tiempo.
                </Body>
              </>
            ) : (
              <>
                <Button
                  title={
                    current.feesDue.length ? 'Terminar viaje (cobré la tasa)' : 'Terminar viaje'
                  }
                  loading={busy}
                  onPress={() =>
                    void step(current, 'complete', 'Viaje terminado.').then((ride) => {
                      if (ride?.canRatePassenger) setFinished(ride);
                    })
                  }
                />
                {/* The passenger did not pay the earlier fee: it stays owed, the line owes nothing. */}
                {current.feesDue.length ? (
                  <Button
                    variant="secondary"
                    title="Terminar sin cobrar la tasa"
                    disabled={busy}
                    onPress={() =>
                      void step(
                        current,
                        'complete',
                        'Viaje terminado. La tasa queda pendiente para el próximo viaje del pasajero.',
                        { feesCollected: false },
                      )
                    }
                  />
                ) : null}
              </>
            )}
            {/* The emergency button (ADR-043): calls 911 and alerts the VTP team. */}
            <Button
              variant="danger"
              title="Emergencia"
              disabled={busy}
              onPress={() =>
                Alert.alert(
                  '¿Estás en peligro?',
                  `Llamaremos al ${EMERGENCY_PHONE} y avisaremos al equipo de VTP con los datos del viaje y tu ubicación.`,
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    {
                      text: `Llamar al ${EMERGENCY_PHONE} y avisar`,
                      style: 'destructive',
                      onPress: () => {
                        void Linking.openURL(`tel:${EMERGENCY_PHONE}`);
                        // No signal: keep trying for a while (ADR-095).
                        void (async () => {
                          try {
                            const sent = await sendSosWithRetry(
                              () =>
                                api.request(`/me/taxi/rides/${current.id}/sos`, { method: 'POST' }),
                              {
                                onWaiting: () =>
                                  setMessage({
                                    tone: 'warning',
                                    text: `No hay señal: aún no avisamos a VTP. Llama al ${EMERGENCY_PHONE} y no cierres la app; seguimos intentando unos minutos.`,
                                  }),
                              },
                            ).done;
                            setMessage(
                              sent
                                ? {
                                    tone: 'success',
                                    text: 'Avisamos al equipo de VTP: ya tienen los datos del viaje.',
                                  }
                                : {
                                    tone: 'error',
                                    text: `No pudimos avisar a VTP por falta de señal. Llama al ${EMERGENCY_PHONE}.`,
                                  },
                            );
                          } catch (e) {
                            setMessage({ tone: 'error', text: userMessage(e) });
                          }
                        })();
                      },
                    },
                  ],
                )
              }
            />
          </Card>
        </>
      ) : null}
      {data?.upcoming.length ? (
        <>
          <Heading>Viajes programados</Heading>
          {data.upcoming.map((ride) => (
            <Card key={ride.id}>
              <RouteLine {...rideEnds(ride)} />
              <Body muted>{requestSummary(ride)}</Body>
              <Body muted>
                {[ride.passenger.firstName, ride.passenger.lastName].filter(Boolean).join(' ') ||
                  'Pasajero'}
                {ride.passenger.phone ? ` · ${localPhone(ride.passenger.phone)}` : ''} ·{' '}
                {formatMoney(ride.fare.amount, ride.fare.currency)}
              </Body>
            </Card>
          ))}
        </>
      ) : null}
      {!current && data ? (
        <>
          <PageTitle title="Solicitudes de taxi" />
          {data.lines.length === 0 ? (
            <Body muted>
              Solo los conductores de una línea de taxis o de mototaxis activa ven las solicitudes.
            </Body>
          ) : !data.online ? (
            <Body muted>Estás desconectado: conéctate para ver y tomar solicitudes.</Body>
          ) : data.requests.length === 0 ? (
            <Body muted>
              No hay solicitudes en tus terminales ni en tus tramos. Esta lista se actualiza sola.
            </Body>
          ) : (
            data.requests.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                board={data}
                open={taking === request.id}
                busy={busy}
                onOpen={() => {
                  setMessage(null);
                  setTaking(taking === request.id ? null : request.id);
                }}
                onAccept={(body) =>
                  run(
                    () =>
                      api.request(`/me/taxi/rides/${request.id}/accept`, { method: 'POST', body }),
                    'Tomaste el viaje. El pasajero ya ve tu placa y la tarifa.',
                  )
                }
              />
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}

function RequestCard({
  request,
  board,
  open,
  busy,
  onOpen,
  onAccept,
}: {
  request: TaxiRequest;
  board: DriverTaxiBoard;
  open: boolean;
  busy: boolean;
  onOpen: () => void;
  onAccept: (body: {
    organizationId: string;
    vehicleId: string;
    fareAmount?: string;
    fareCurrency?: Currency;
  }) => Promise<void>;
}) {
  const [lineId, setLineId] = useState(board.lines[0]?.organization.id ?? '');
  const line = board.lines.find((l) => l.organization.id === lineId) ?? board.lines[0];
  const [vehicleId, setVehicleId] = useState(line?.vehicles[0]?.id ?? '');
  const [fare, setFare] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const amount = parseFare(fare);
  // Stretch rides cost the line's fixed fare for the stretch: nothing to type (ADR-028).
  const fixedFare = request.kind === 'stretch';
  const vehicle = line?.vehicles.find((v) => v.id === vehicleId) ?? line?.vehicles[0];
  const quick = fixedFare && board.lines.length === 1 && line?.vehicles.length === 1;

  return (
    <Card>
      <RouteLine {...rideEnds(request)} />
      <Body muted>
        {requestSummary(request)}
        {request.distanceKm !== null
          ? ` · a ${request.distanceKm.toLocaleString('es-VE')} km de ti`
          : ''}
      </Body>
      {request.paidWithPack ? <Badge label="Pagado con paquete" tone="success" /> : null}
      {feesNotice(request.feesDue) ? <Body muted>{feesNotice(request.feesDue)}</Body> : null}
      {request.passengerFirstName || request.notes ? (
        <Body muted>
          {[
            request.passengerFirstName,
            request.passengerRating?.average
              ? `★ ${request.passengerRating.average.toLocaleString('es-VE')}`
              : null,
            request.notes,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Body>
      ) : null}
      {open && line ? (
        <>
          {board.lines.length > 1 ? (
            <Segmented
              label="Línea"
              options={board.lines.map((l) => ({
                value: l.organization.id,
                label: l.organization.tradeName ?? l.organization.legalName,
              }))}
              value={line.organization.id}
              onChange={(id) => {
                setLineId(id);
                setVehicleId(
                  board.lines.find((l) => l.organization.id === id)?.vehicles[0]?.id ?? '',
                );
              }}
            />
          ) : null}
          {line.vehicles.length ? (
            <Segmented
              label="Vehículo"
              options={line.vehicles.map((v) => ({ value: v.id, label: v.plate }))}
              value={vehicle!.id}
              onChange={setVehicleId}
            />
          ) : (
            <Banner tone="warning">Tu línea no tiene vehículos activos registrados.</Banner>
          )}
          {fixedFare ? (
            <Body muted>Se cobra la tarifa de tu línea para este tramo.</Body>
          ) : (
            <>
              <Segmented
                label="Moneda"
                options={CURRENCY_OPTIONS}
                value={currency}
                onChange={setCurrency}
              />
              <Field
                label="Tarifa"
                placeholder="8,00"
                keyboardType="decimal-pad"
                value={fare}
                onChangeText={setFare}
                error={
                  fare && !amount
                    ? 'Escribe un monto mayor que cero, con hasta dos decimales.'
                    : undefined
                }
              />
            </>
          )}
          <Button
            title="Tomar el viaje"
            size="large"
            loading={busy}
            disabled={(!fixedFare && !amount) || !vehicle}
            onPress={() =>
              void onAccept({
                organizationId: line.organization.id,
                vehicleId: vehicle!.id,
                ...(fixedFare ? {} : { fareAmount: amount!, fareCurrency: currency }),
              })
            }
          />
          <Button variant="link" title="Cancelar" onPress={onOpen} />
        </>
      ) : (
        <Button
          size="large"
          title="Tomar"
          disabled={busy}
          onPress={
            // One line, one vehicle and a fixed fare: nothing to choose, so one tap takes it.
            quick
              ? () =>
                  void onAccept({ organizationId: line!.organization.id, vehicleId: vehicle!.id })
              : onOpen
          }
        />
      )}
    </Card>
  );
}
