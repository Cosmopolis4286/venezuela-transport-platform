import {
  Banner,
  Body,
  Button,
  Field,
  LoadError,
  PageTitle,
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
import { useT } from '@/i18n/use-t';
import { isClockTime, quickTimes, scheduleDays } from '@/lib/depart-times';

const SEATS = Array.from({ length: DRIVER_DEPARTURE_MAX_SEATS }, (_, i) => String(i + 1));

/**
 * "Voy saliendo" (ADR-056): in three taps the driver publishes a departure today on a route their
 * company allows: the route (sector), the time and the free seats. Passengers can book it at once.
 */
export default function DepartNowScreen() {
  const { t, locale } = useT();
  const { api } = useAuth();
  const routes = useApi<DriverRouteOption[]>('/me/driving/routes');
  const [routeId, setRouteId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const times = quickTimes(now, locale);
  const [time, setTime] = useState<string | null>(null);
  // Independent drivers may also schedule a later day (ADR-323): the day, and any time that day.
  const days = scheduleDays(now, DRIVER_SCHEDULED_AHEAD_DAYS, locale);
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
      <PageTitle title={t.screens.departNow} />
      <Body muted>{t.departNow.intro}</Body>
      {routes.loading && !routes.data ? <ActivityIndicator /> : null}
      {routes.error && !routes.data ? (
        <LoadError onRetry={routes.reload} loading={routes.loading}>
          {routes.error.userMessage}
        </LoadError>
      ) : null}
      {routes.data && !routes.data.length ? (
        <Banner tone="info">{t.departNow.noRoutes}</Banner>
      ) : null}
      {routes.data?.length ? (
        <>
          <Segmented
            label={t.departNow.route}
            options={routes.data.map((r) => ({
              value: r.id,
              label: `${r.from.name} → ${r.to.name}`,
            }))}
            value={chosenRoute ?? ''}
            onChange={setRouteId}
          />
          {canSchedule ? (
            <Segmented label={t.departNow.day} options={days} value={day} onChange={setDay} />
          ) : null}
          {later ? (
            <Field
              label={t.departNow.clock}
              mask="time"
              value={clock}
              onChangeText={setClock}
              hint={t.departNow.clockHint}
            />
          ) : times.length ? (
            <Segmented
              label={t.departNow.time}
              options={times}
              value={chosenTime ?? ''}
              onChange={setTime}
            />
          ) : (
            <Banner tone="info">{t.departNow.tooLate}</Banner>
          )}
          <Segmented
            label={t.departNow.seats(later || canSchedule ? 4 : 3)}
            options={SEATS.map((value) => ({ value, label: value }))}
            value={seats}
            onChange={setSeats}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.departNow.publish}
            size="large"
            loading={busy}
            disabled={!chosenRoute || !chosenTime}
            onPress={() => void publish()}
          />
        </>
      ) : null}
    </Screen>
  );
}
