import { Ionicons } from '@expo/vector-icons';
import {
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  PageTitle,
  PressableScale,
  Screen,
  SectionLabel,
  Segmented,
  SkeletonList,
  Text,
  spacing,
  useApi,
  useAuth,
  useColors,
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
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { feedback } from '@/lib/feedback';
import { isClockTime, quickTimes, scheduleDays } from '@/lib/depart-times';

/** One route to publish on: «from → to», with the company and the route's name under it. */
function RouteCard({
  route,
  selected,
  onPress,
}: {
  route: DriverRouteOption;
  selected: boolean;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${route.from.name} → ${route.to.name}. ${route.organization.name}`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.lg,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.card,
      }}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? colors.primary : colors.faint}
        accessibilityElementsHidden
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
          {route.from.name} → {route.to.name}
        </Text>
        <Text style={{ color: colors.muted }}>
          {route.organization.name} · {route.name}
        </Text>
      </View>
    </PressableScale>
  );
}

/** Free seats with big − and + buttons: faster and harder to miss than a row of numbers. */
function SeatStepper({
  value,
  max,
  onChange,
  fewer,
  more,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  fewer: string;
  more: string;
}) {
  const colors = useColors();
  const button = (name: 'remove' | 'add', label: string, disabled: boolean, next: number) => (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={{
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? colors.surface : colors.primary,
      }}
    >
      <Ionicons name={name} size={28} color={disabled ? colors.faint : '#ffffff'} />
    </PressableScale>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.lg,
      }}
    >
      {button('remove', fewer, value <= 1, value - 1)}
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: colors.text, fontSize: 40, fontWeight: '800' }}
      >
        {value}
      </Text>
      {button('add', more, value >= max, value + 1)}
    </View>
  );
}

/**
 * "Voy saliendo" (ADR-056): in three taps the driver publishes a departure today on a route their
 * company allows: the route (sector), the time and the free seats. Passengers can book it at once.
 */
export default function DepartNowScreen() {
  const { t, locale } = useT();
  const colors = useColors();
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
  const [seats, setSeats] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosenRoute = routeId ?? routes.data?.[0]?.id ?? null;
  const route = routes.data?.find((r) => r.id === chosenRoute) ?? null;
  const canSchedule = route?.scheduling ?? false;
  const maxSeats = DRIVER_DEPARTURE_MAX_SEATS;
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
          seats: Math.min(seats, maxSeats),
          ...(later ? { serviceDate: day } : {}),
        },
      });
      feedback('success');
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
      {routes.loading && !routes.data ? <SkeletonList count={2} /> : null}
      {routes.error && !routes.data ? (
        <LoadError onRetry={routes.reload} loading={routes.loading}>
          {routes.error.userMessage}
        </LoadError>
      ) : null}
      {routes.data && !routes.data.length ? (
        <>
          <EmptyState
            icon="bus-outline"
            title={t.departNow.emptyTitle}
            hint={t.departNow.emptyHint}
            actionTitle={t.departNow.seeOpen}
            onAction={() => router.push('/open-departures')}
          />
          <Button
            variant="secondary"
            title={t.departNow.getHelp}
            onPress={() => router.push('/help')}
          />
        </>
      ) : null}
      {routes.data?.length ? (
        <>
          <SectionLabel>{t.departNow.route}</SectionLabel>
          <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
            {routes.data.map((r) => (
              <RouteCard
                key={r.id}
                route={r}
                selected={r.id === chosenRoute}
                onPress={routes.data!.length > 1 ? () => setRouteId(r.id) : undefined}
              />
            ))}
          </View>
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
          <SectionLabel>{t.departNow.seats(later || canSchedule ? 4 : 3)}</SectionLabel>
          <SeatStepper
            value={Math.min(seats, maxSeats)}
            max={maxSeats}
            onChange={setSeats}
            fewer={t.departNow.fewer}
            more={t.departNow.more}
          />
          {seats >= maxSeats ? <Body muted>{t.departNow.max(maxSeats)}</Body> : null}
          {route && chosenTime ? (
            <Card>
              <Body muted>{t.departNow.summary}</Body>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>
                {route.from.name} → {route.to.name}
              </Text>
              <Text style={{ color: colors.text, fontSize: 16 }}>
                {t.departNow.summaryWhen(
                  days.find((d) => d.value === day)?.label ?? '',
                  chosenTime,
                )}
                {' · '}
                {t.departNow.summarySeats(Math.min(seats, maxSeats))}
              </Text>
              <Body muted>{t.departNow.summaryHint}</Body>
            </Card>
          ) : null}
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
