import {
  Banner,
  Body,
  Button,
  Field,
  PageTitle,
  Screen,
  Segmented,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { DRIVER_DEPARTURE_MAX_SEATS, type DriverTrip, type NearbyStop } from '@vtp/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useT } from '@/i18n/use-t';

const SEATS = Array.from({ length: DRIVER_DEPARTURE_MAX_SEATS }, (_, i) => String(i + 1));
/** Venezuela is UTC-4 all year. */
const venezuelaDay = (offsetDays: number) =>
  new Date(Date.now() - 4 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

/**
 * A departure to a locality VTP is still reviewing (ADR-322): from where, which day, at what time,
 * how many seats and the price. Passengers see the destination «por confirmar».
 */
export default function LocalityDepartureScreen() {
  const { api } = useAuth();
  const { t } = useT();
  const params = useLocalSearchParams<{
    proposalId: string;
    name: string;
    latitude: string;
    longitude: string;
  }>();
  const origins = useApi<NearbyStop[]>(
    `/stops/nearby?latitude=${params.latitude}&longitude=${params.longitude}&radiusKm=150`,
    { auth: false },
  );
  const choices = (origins.data ?? []).filter((s) => !s.provisional).slice(0, 8);
  const [origin, setOrigin] = useState<string | null>(null);
  const [day, setDay] = useState('0');
  const [time, setTime] = useState('');
  const [seats, setSeats] = useState('4');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = origin ?? choices[0]?.id ?? null;
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && /^\d+([.,]\d{1,2})?$/.test(price);

  const publish = async () => {
    if (!chosen || !valid) return;
    setBusy(true);
    setError(null);
    try {
      const trip = await api.request<DriverTrip>('/me/driving/provisional-departures', {
        body: {
          proposalId: params.proposalId,
          originStopId: chosen,
          date: venezuelaDay(Number(day)),
          departureTime: time,
          seats: Number(seats),
          price: price.replace(',', '.'),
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
      <PageTitle title={t.locality.departureTitle(params.name ?? '')} />
      <Body muted>{t.locality.departureIntro}</Body>
      {origins.loading && !origins.data ? <ActivityIndicator /> : null}
      {origins.data && !choices.length ? <Banner tone="info">{t.locality.noStops}</Banner> : null}
      {choices.length ? (
        <>
          <Segmented
            label={t.locality.from}
            options={choices.map((s) => ({ value: s.id, label: `${s.name} · ${s.city}` }))}
            value={chosen ?? ''}
            onChange={setOrigin}
          />
          <Segmented
            label={t.locality.day}
            options={[
              { value: '0', label: t.operations.today },
              { value: '1', label: t.operations.tomorrow },
            ]}
            value={day}
            onChange={setDay}
          />
          <Field
            label={t.locality.time}
            value={time}
            onChangeText={setTime}
            placeholder="05:30"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
          <Segmented
            label={t.locality.seats}
            options={SEATS.map((value) => ({ value, label: value }))}
            value={seats}
            onChange={setSeats}
          />
          <Field
            label={t.locality.price}
            value={price}
            onChangeText={setPrice}
            placeholder="8.00"
            keyboardType="decimal-pad"
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.locality.publishDeparture}
            loading={busy}
            disabled={!chosen || !valid}
            onPress={() => void publish()}
          />
        </>
      ) : null}
    </Screen>
  );
}
