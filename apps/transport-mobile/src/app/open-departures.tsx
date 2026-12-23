import {
  Banner,
  Body,
  Button,
  Card,
  Hero,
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
import { openDepartureWhen } from '@/lib/open-departure';

const todayInVenezuela = () => new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * "Salidas libres" (ADR-205): departures of the platform's line that have no driver yet. An
 * independent driver takes one with their own vehicle; if two ask at once, the first wins.
 */
export default function OpenDeparturesScreen() {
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
      <Hero title="Salidas libres" />
      <Body muted>
        Salidas de los próximos días que todavía no tienen conductor. Toma la que te sirva: sale con
        tu vehículo y tus pasajeros ya pueden reservarla.
      </Body>
      {open.loading && !open.data ? <ActivityIndicator /> : null}
      {open.error && !open.data ? <Banner tone="error">{open.error.userMessage}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {open.data && !open.data.length ? (
        <Banner tone="info">No hay salidas libres por ahora. Vuelve a mirar más tarde.</Banner>
      ) : null}
      {open.data?.map((departure) => {
        const key = `${departure.scheduleId}:${departure.serviceDate}`;
        return (
          <Card key={key}>
            <Subheading>
              {departure.from.name} → {departure.to.name}
            </Subheading>
            <Body>
              {openDepartureWhen(departure, today)} · {departure.seats} puestos
            </Body>
            <Body muted>
              {departure.vehicle
                ? `Con tu vehículo ${departure.vehicle.plate}`
                : 'Necesitas un vehículo tuyo de este tipo para tomarla.'}
            </Body>
            <Button
              title="Tomar esta salida"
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
