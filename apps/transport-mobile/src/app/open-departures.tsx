import {
  Banner,
  Body,
  Button,
  Card,
  LoadError,
  PageTitle,
  Screen,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import type { DriverTrip, OpenDeparture } from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useT } from '@/i18n/use-t';
import { openDepartureWhen } from '@/lib/open-departure';

const todayInVenezuela = () => new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * "Salidas libres" (ADR-205): departures of the platform's line that have no driver yet. An
 * independent driver takes one with their own vehicle; if two ask at once, the first wins.
 */
export default function OpenDeparturesScreen() {
  const { t, locale } = useT();
  const { api } = useAuth();
  const open = useApi<OpenDeparture[]>('/me/driving/open');
  const [taking, setTaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayInVenezuela();

  const take = async (departure: OpenDeparture) => {
    const key = `${departure.scheduleId}:${departure.serviceDate}`;
    setTaking(key);
    setError(null);
    try {
      const trip = await api.request<DriverTrip>('/me/driving/claims', {
        body: { scheduleId: departure.scheduleId, serviceDate: departure.serviceDate },
      });
      router.replace({ pathname: '/trip/[tripId]', params: { tripId: trip.id } });
    } catch (e) {
      setError(userMessage(e));
      setTaking(null);
      void open.reload();
    }
  };

  return (
    <Screen>
      <PageTitle title={t.screens.openDepartures} />
      <Body muted>{t.openDepartures.intro}</Body>
      {open.loading && !open.data ? <ActivityIndicator /> : null}
      {open.error && !open.data ? (
        <LoadError onRetry={open.reload} loading={open.loading}>
          {open.error.userMessage}
        </LoadError>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {open.data && !open.data.length ? <Banner tone="info">{t.openDepartures.none}</Banner> : null}
      {open.data?.map((departure) => {
        const key = `${departure.scheduleId}:${departure.serviceDate}`;
        return (
          <Card key={key}>
            <Subheading>
              {departure.from.name} → {departure.to.name}
            </Subheading>
            <Body>
              {openDepartureWhen(departure, today, locale)} ·{' '}
              {t.openDepartures.seats(departure.seats)}
            </Body>
            <Body muted>
              {departure.vehicle
                ? t.openDepartures.withVehicle(departure.vehicle.plate)
                : t.openDepartures.needVehicle}
            </Body>
            <Button
              title={t.openDepartures.take}
              loading={taking === key}
              disabled={!departure.vehicle || taking !== null}
              onPress={() => void take(departure)}
            />
          </Card>
        );
      })}
    </Screen>
  );
}
