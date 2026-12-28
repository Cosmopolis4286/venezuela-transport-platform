import {
  DEPART_EARLY_HOURS,
  daysBetween,
  localTime,
  networkClock,
  PARCEL_SIZE_LABELS,
  PARCEL_STATUS_LABELS,
  type DriverManifest,
  type DriverParcel,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  PageTitle,
  Row,
  Screen,
  Subheading,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
  webUrl,
} from '@vtp/mobile-core';
import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, RefreshControl, Share } from 'react-native';
import { InitialTile, TripTimeline } from '@/components/trip-timeline';
import { tripDay, tripFill, tripLoad } from '@/lib/driver-trip';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { tripWithPending } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { pickupList, waitLeft } from '@/lib/pickup';
import { bookingPath, shareMessage } from '@/lib/share-departure';
import { PickupStopCard, PinCheck } from '@/lib/trip-cards';
import { TripClosingCard } from '@/lib/trip-closing-card';
import { useTripPosition } from '@/lib/use-trip-position';
import { SavedAt } from '@/lib/saved-at';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** A driver's trip: when, which vehicle, and who boards and alights at each stop. */
export default function TripScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const manifest = useApi<DriverManifest>(`/me/driving/${encodeURIComponent(tripId)}/passengers`);
  const cargo = useApi<DriverParcel[]>(`/me/driving/${encodeURIComponent(tripId)}/parcels`);
  useRefreshOnFocus(manifest.reload, 0);
  useRefreshOnFocus(cargo.reload, 0);
  const user = useCurrentUser();
  const outbox = useOutbox();
  const trip = manifest.data ? tripWithPending(manifest.data, outbox.pending) : undefined;
  const { api } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Llegué" said without signal: the countdown runs here anyway (ADR-052).
  const [localArrivals, setLocalArrivals] = useState<Record<string, string>>({});
  const [arriving, setArriving] = useState<string | null>(null);
  const [notices, setNotices] = useState<Record<string, string>>({});
  const arrivals: Record<string, string> = { ...localArrivals };
  for (const stop of trip?.stops ?? []) if (stop.arrivedAt) arrivals[stop.id] = stop.arrivedAt;
  // Ticks every second while a wait counts down.
  const [now, setNow] = useState(() => Date.now());
  const counting = Object.values(arrivals).some((at) => waitLeft(at, now) > 0);
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  const arrive = async (stopId: string) => {
    setArriving(stopId);
    const at = new Date().toISOString();
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/stops/${stopId}/arrived`, {
          method: 'POST',
        }),
      );
      setNotices((n) => ({ ...n, [stopId]: 'Les avisamos a los pasajeros de esta parada.' }));
      await manifest.reload();
    } catch (e) {
      setNotices((n) => ({
        ...n,
        [stopId]: noSignal(e)
          ? 'Sin señal: no pudimos avisarles. Espera igual los 2 minutos.'
          : userMessage(e),
      }));
      if (noSignal(e)) setLocalArrivals((a) => ({ ...a, [stopId]: at }));
    } finally {
      setNow(Date.now());
      setArriving(null);
    }
  };

  // The real-time map (ADR-062): shares the car's position while the trip is in course.
  const mapOn = !!trip?.live && trip.live.map !== 'off';
  const [sharingChoice, setSharingChoice] = useState<boolean | null>(null);
  const sharing = sharingChoice ?? trip?.live?.sharing ?? false;
  const inCourse = !!trip?.departedAt && !trip.arrivedAt;
  const position = useTripPosition(tripId, mapOn && inCourse && sharing);
  const setSharing = async (on: boolean) => {
    setError(null);
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/sharing`, {
          method: 'PUT',
          body: { on },
        }),
      );
      setSharingChoice(on);
    } catch (e) {
      setError(noSignal(e) ? 'Sin señal: no se pudo cambiar. Inténtalo de nuevo.' : userMessage(e));
    }
  };

  // An independent driver gives back a departure they took, before it leaves (ADR-205).
  const release = async () => {
    setBusy(true);
    setError(null);
    try {
      await withTimeout(
        api.request(`/me/driving/claims/${encodeURIComponent(tripId)}`, { method: 'DELETE' }),
      );
      router.replace('/');
    } catch (e) {
      setError(
        noSignal(e) ? 'Sin señal: no se pudo devolver. Inténtalo de nuevo.' : userMessage(e),
      );
      setBusy(false);
    }
  };

  // A departure the driver published: cancelling it also tells the passengers who booked (ADR-323).
  const cancelOwn = () =>
    Alert.alert(
      'Cancelar esta salida',
      'Se avisa a los pasajeros que ya reservaron y se les devuelve su dinero. No se puede deshacer.',
      [
        { text: 'Volver', style: 'cancel' },
        {
          text: 'Cancelar la salida',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            setError(null);
            withTimeout(
              api.request(`/me/driving/departures/${encodeURIComponent(tripId)}`, {
                method: 'DELETE',
              }),
            )
              .then(() => router.replace('/'))
              .catch((e: unknown) => {
                setError(
                  noSignal(e)
                    ? 'Sin señal: no se pudo cancelar. Inténtalo de nuevo.'
                    : userMessage(e),
                );
                setBusy(false);
              });
          },
        },
      ],
    );

  // The public booking link, to send by WhatsApp or anywhere (ADR-323).
  const shareLink = () =>
    void Share.share({ message: shareMessage(trip!, webUrl(bookingPath(trip!), 'es')) });

  const mark = async (step: 'depart' | 'arrive') => {
    setBusy(true);
    setError(null);
    // The time the driver tapped, kept if it has to be sent later (ADR-051).
    const at = new Date().toISOString();
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/${step}`, { body: { at } }),
      );
      await manifest.reload();
    } catch (e) {
      const early =
        step === 'depart' &&
        Date.parse(trip!.departsAt) - DEPART_EARLY_HOURS * 3_600_000 > Date.parse(at);
      if (noSignal(e) && early) {
        setError(`Sin señal. La salida se marca desde ${DEPART_EARLY_HOURS} horas antes.`);
      } else if (noSignal(e)) {
        enqueue(api, user.id, {
          id: `${step}-${tripId}`,
          kind: step,
          tripId,
          at,
          label: `${step === 'depart' ? 'Salida' : 'Llegada'} · ${manifest.data?.route.name ?? ''}`,
        });
      } else {
        setError(userMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={manifest.loading || cargo.loading}
          onRefresh={() => void Promise.all([manifest.reload(), cargo.reload()])}
        />
      }
    >
      {manifest.savedAt ? (
        <SavedAt savedAt={manifest.savedAt} />
      ) : manifest.error ? (
        <Banner tone="error">{manifest.error.userMessage}</Banner>
      ) : null}
      {trip ? (
        <>
          <PageTitle title={trip.route.name} />
          <Card>
            <Row>
              <InitialTile name={trip.organization.tradeName ?? trip.organization.legalName} />
              <Body>
                {trip.organization.tradeName ?? trip.organization.legalName} · {tripDay(trip)}
              </Body>
            </Row>
            <TripTimeline
              departs={localTime(trip.departsAt)}
              arrives={localTime(trip.arrivesAt)}
              from={trip.from.name}
              to={trip.to.name}
              extraDays={daysBetween(trip.departsAt, trip.arrivesAt)}
            />
            <Body muted>{tripLoad(trip)}</Body>
            {tripFill(trip) ? <Banner tone="info">{tripFill(trip)}</Banner> : null}
            {trip.emptySeatsPaid > 0 ? (
              <Banner tone="info">
                {trip.emptySeatsPaid === 1
                  ? 'Un pasajero pagó el puesto vacío: el carro es suyo y puede salir ya, sin esperar a que se llene.'
                  : `Un pasajero pagó los ${trip.emptySeatsPaid} puestos vacíos: el carro es suyo y puede salir ya, sin esperar a que se llene.`}
              </Banner>
            ) : null}
          </Card>

          <Card>
            <Subheading>Estado del viaje</Subheading>
            {trip.arrivedAt ? (
              <Badge
                label={`Salió ${networkClock(trip.departedAt!)} · llegó ${networkClock(trip.arrivedAt)}`}
                tone="success"
              />
            ) : trip.departedAt ? (
              <>
                <Badge
                  label={`En ruta desde las ${networkClock(trip.departedAt)}`}
                  tone="warning"
                />
                <Button title="Marcar llegada" loading={busy} onPress={() => void mark('arrive')} />
              </>
            ) : (
              <>
                <Body muted>Marca la salida al dejar el terminal (desde 2 horas antes).</Body>
                <Button title="Marcar salida" loading={busy} onPress={() => void mark('depart')} />
              </>
            )}
            {!trip.departedAt ? (
              <Button variant="secondary" title="Compartir por WhatsApp" onPress={shareLink} />
            ) : null}
            {trip.ownDeparture && !trip.departedAt ? (
              <Button
                variant="secondary"
                title="Cancelar esta salida"
                loading={busy}
                onPress={cancelOwn}
              />
            ) : trip.organization.operatedByPlatform && !trip.departedAt ? (
              <Button
                variant="secondary"
                title="Devolver esta salida"
                loading={busy}
                onPress={() => void release()}
              />
            ) : null}
            {trip.pendingStep ? (
              <Banner tone="warning">
                Marcado sin señal: se enviará solo cuando vuelva la señal.
              </Banner>
            ) : null}
            {error ? <Banner tone="error">{error}</Banner> : null}
          </Card>

          {mapOn && inCourse ? (
            <Card>
              <Subheading>Mapa en vivo</Subheading>
              <Body muted>
                {sharing
                  ? position === 'denied'
                    ? 'Sin permiso de ubicación: actívalo en los ajustes del teléfono para que los pasajeros te vean.'
                    : position === 'unavailable'
                      ? 'No se pudo leer la ubicación del teléfono.'
                      : 'Compartiendo dónde estás con los pasajeros (mantén la app abierta).'
                  : 'No estás compartiendo tu ubicación: los pasajeros no te ven en el mapa.'}
              </Body>
              <Button
                variant={sharing ? 'secondary' : 'primary'}
                title={sharing ? 'Pausar' : 'Compartir mi ubicación'}
                onPress={() => void setSharing(!sharing)}
              />
            </Card>
          ) : null}

          {trip.departedAt ? (
            <TripClosingCard organizationId={trip.organization.id} tripId={trip.id} />
          ) : null}

          <Card>
            <Subheading>Encomiendas del viaje ({cargo.data?.length ?? 0})</Subheading>
            {cargo.error ? <Banner tone="error">{cargo.error.userMessage}</Banner> : null}
            {cargo.data && cargo.data.length > 0 ? (
              cargo.data.map((parcel) => (
                <Card key={parcel.id}>
                  <Row>
                    <Body>
                      #{parcel.code} · {PARCEL_SIZE_LABELS[parcel.size]}
                    </Body>
                    <Badge
                      label={PARCEL_STATUS_LABELS[parcel.status]}
                      tone={
                        parcel.status === 'arrived' || parcel.status === 'delivered'
                          ? 'success'
                          : 'warning'
                      }
                    />
                  </Row>
                  <Body>{parcel.description}</Body>
                  <Body muted>
                    {parcel.from.city} · {parcel.from.name} → {parcel.to.city} · {parcel.to.name}
                  </Body>
                </Card>
              ))
            ) : (
              <Body muted>
                {cargo.loading
                  ? 'Cargando manifiesto…'
                  : 'Este viaje no tiene encomiendas asignadas.'}
              </Body>
            )}
          </Card>

          <PinCheck
            organizationId={trip.organization.id}
            tripId={trip.id}
            onBoarded={() => void manifest.reload()}
          />

          <Subheading>Recogida, parada por parada ({trip.passengers.length})</Subheading>
          {trip.passengers.length === 0 ? (
            <Body muted>Todavía nadie ha reservado este viaje.</Body>
          ) : (
            pickupList(trip).map((pickup) => (
              <PickupStopCard
                key={pickup.stop.id}
                pickup={pickup}
                arrivedAt={arrivals[pickup.stop.id] ?? null}
                now={now}
                canArrive={!trip.arrivedAt}
                busy={arriving === pickup.stop.id}
                notice={notices[pickup.stop.id] ?? null}
                onArrive={() => void arrive(pickup.stop.id)}
              />
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}
