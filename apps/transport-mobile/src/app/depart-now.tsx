import {
  Banner,
  Body,
  Button,
  Field,
  Hero,
  Screen,
  Segmented,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  DRIVER_DEPARTURE_MAX_SEATS,
  DRIVER_SCHEDULED_AHEAD_DAYS,
  type DriverRouteOption,
  type DriverTrip,
} from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { isClockTime, quickTimes, scheduleDays } from '@/lib/depart-times';

const SEATS = Array.from({ length: DRIVER_DEPARTURE_MAX_SEATS }, (_, i) => String(i + 1));

/**
 * "Voy saliendo" (ADR-056): in three taps the driver publishes a departure today on a route their
 * company allows: the route (sector), the time and the free seats. Passengers can book it at once.
 */
export default function DepartNowScreen() {
  const { api } = useAuth();
  const routes = useApi<DriverRouteOption[]>('/me/driving/routes');
  const [routeId, setRouteId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const times = quickTimes(now);
  const [time, setTime] = useState<string | null>(null);
  // Independent drivers may also schedule a later day (ADR-323): the day, and any time that day.
  const days = scheduleDays(now, DRIVER_SCHEDULED_AHEAD_DAYS);
  const [day, setDay] = useState(days[0]!.value);
  const [clock, setClock] = useState('');
  const [seats, setSeats] = useState('4');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosenRoute = routeId ?? routes.data?.[0]?.id ?? null;
  const canSchedule = routes.data?.find((r) => r.id === chosenRoute)?.scheduling ?? false;
  const later = canSchedule && day !== days[0]!.value;
  const chosenTime = later
    ? isClockTime(clock)
      ? clock
      : null
    : (time ?? times[0]?.value ?? null);

  const publish = async () => {
    if (!chosenRoute || !chosenTime) return;
    setBusy(true);
    setError(null);
    try {
      const trip = await api.request<DriverTrip>('/me/driving/departures', {
        body: {
          routeId: chosenRoute,
          departureTime: chosenTime,
          seats: Number(seats),
          ...(later ? { serviceDate: day } : {}),
        },
      });
      router.replace({ pathname: '/trip/[tripId]', params: { tripId: trip.id } });
    } catch (e) {
      setError(userMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Hero title="Voy saliendo" />
      <Body muted>
        Publica tu salida: los pasajeros la ven y reservan al momento, con la tarifa de la ruta. Tú
        quedas como conductor.
      </Body>
      {routes.loading && !routes.data ? <ActivityIndicator /> : null}
      {routes.error && !routes.data ? (
        <Banner tone="error">{routes.error.userMessage}</Banner>
      ) : null}
      {routes.data && !routes.data.length ? (
        <Banner tone="info">
          Tu empresa todavía no permite publicar salidas en sus rutas. Pídeselo a tu despachador.
        </Banner>
      ) : null}
      {routes.data?.length ? (
        <>
          <Segmented
            label="1. Ruta (sector)"
            options={routes.data.map((r) => ({
              value: r.id,
              label: `${r.from.name} → ${r.to.name}`,
            }))}
            value={chosenRoute ?? ''}
            onChange={setRouteId}
          />
          {canSchedule ? (
            <Segmented label="2. ¿Qué día sales?" options={days} value={day} onChange={setDay} />
          ) : null}
          {later ? (
            <Field
              label="3. ¿A qué hora sales? (HH:MM)"
              mask="time"
              value={clock}
              onChangeText={setClock}
              hint="Hora del terminal de salida, por ejemplo 07:00."
            />
          ) : times.length ? (
            <Segmented
              label="2. ¿A qué hora sales?"
              options={times}
              value={chosenTime ?? ''}
              onChange={setTime}
            />
          ) : (
            <Banner tone="info">Ya es muy tarde para publicar una salida hoy.</Banner>
          )}
          <Segmented
            label={later || canSchedule ? '4. Puestos libres' : '3. Puestos libres'}
            options={SEATS.map((value) => ({ value, label: value }))}
            value={seats}
            onChange={setSeats}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title="Publicar salida"
            loading={busy}
            disabled={!chosenRoute || !chosenTime}
            onPress={() => void publish()}
          />
        </>
      ) : null}
    </Screen>
  );
}
