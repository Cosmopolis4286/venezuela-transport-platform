import {
  TRANSPORT_MODE_LABELS,
  localTime,
  todayInVenezuela,
  type DispatchBoard,
  type DispatchDeparture,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Hero,
  Row,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { SavedAt } from '@/lib/saved-at';
import { departureState, driverName, fittingVehicles, shiftDate } from '@/lib/dispatch-board';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** Vehicle and driver of one departure; changing them needs signal (it affects passengers). */
function AssignPanel({
  board,
  departure,
  organizationId,
  online,
  onDone,
}: {
  board: DispatchBoard;
  departure: DispatchDeparture;
  organizationId: string;
  online: boolean;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const [vehicleId, setVehicleId] = useState(departure.vehicle?.id ?? '');
  const [driverId, setDriverId] = useState(departure.driver?.userId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vehicles = fittingVehicles(board, departure);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request(`/organizations/${organizationId}/dispatch/assignment`, {
        method: 'PUT',
        body: {
          scheduleId: departure.scheduleId,
          serviceDate: departure.serviceDate,
          vehicleId: vehicleId || null,
          driverUserId: driverId || null,
        },
      });
      onDone();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Segmented
        label="Vehículo"
        options={[
          { value: '', label: 'Ninguno' },
          ...vehicles.map((v) => ({
            value: v.id,
            label: `${v.plate}${v.documentAlert ? ' ⚠' : ''}`,
          })),
        ]}
        value={vehicleId}
        onChange={setVehicleId}
      />
      <Segmented
        label="Conductor"
        options={[
          { value: '', label: 'Ninguno' },
          ...board.drivers.map((d) => ({ value: d.userId, label: driverName(d) })),
        ]}
        value={driverId}
        onChange={setDriverId}
      />
      <Button title="Guardar" loading={busy} disabled={!online} onPress={() => void save()} />
      {!online ? <Body muted>Para asignar necesitas señal.</Body> : null}
    </>
  );
}

function DepartureCard({
  board,
  departure,
  organizationId,
  online,
  onChanged,
}: {
  board: DispatchBoard;
  departure: DispatchDeparture;
  organizationId: string;
  online: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const state = departureState(departure);
  const editable = !departure.cancellation && !departure.departedAt;
  return (
    <Card>
      <Row>
        <Body>{localTime(departure.departsAt)}</Body>
        <Badge label={state.label} tone={state.tone} />
      </Row>
      <Body>{departure.route.name}</Body>
      <Body muted>
        {TRANSPORT_MODE_LABELS[departure.mode]} · {departure.soldSeats}/{departure.capacity}{' '}
        vendidos
        {departure.heldSeats ? ` · ${departure.heldSeats} apartados` : ''}
      </Body>
      <Body muted>
        {departure.vehicle ? departure.vehicle.plate : 'Sin vehículo'} ·{' '}
        {departure.driver ? driverName(departure.driver) : 'Sin conductor'}
      </Body>
      {departure.cancellation ? <Body muted>{departure.cancellation.reason}</Body> : null}
      {editable ? (
        open ? (
          <>
            <AssignPanel
              board={board}
              departure={departure}
              organizationId={organizationId}
              online={online}
              onDone={() => {
                setOpen(false);
                onChanged();
              }}
            />
            <Button variant="secondary" title="Cerrar" onPress={() => setOpen(false)} />
          </>
        ) : (
          <Button
            variant="secondary"
            title={departure.vehicle && departure.driver ? 'Cambiar asignación' : 'Asignar'}
            onPress={() => setOpen(true)}
          />
        )
      ) : null}
    </Card>
  );
}

/**
 * Operaciones móviles, despacho: the day's departures of a line or terminal and who drives each.
 * Without signal it shows the last copy saved on the phone and cannot assign (ADR-090).
 */
export default function Operations() {
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name: string;
  }>();
  const today = todayInVenezuela();
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const date = day === 'today' ? today : shiftDate(today, 1);
  const board = useApi<DispatchBoard>(
    organizationId ? `/organizations/${organizationId}/dispatch?date=${date}` : null,
  );
  const { reload } = board;
  useRefreshOnFocus(reload);
  const online = !board.savedAt;

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={board.loading} onRefresh={() => void reload()} />}
    >
      <Hero title="Salidas del día" subtitle={name} />
      <Segmented
        options={[
          { value: 'today', label: 'Hoy' },
          { value: 'tomorrow', label: 'Mañana' },
        ]}
        value={day}
        onChange={setDay}
      />
      {board.savedAt ? <SavedAt savedAt={board.savedAt} /> : null}
      {board.error && !board.data ? <Banner tone="error">{board.error.userMessage}</Banner> : null}
      {board.data ? (
        board.data.departures.length ? (
          <>
            <Subheading>{board.data.departures.length} salidas</Subheading>
            {board.data.departures.map((d) => (
              <DepartureCard
                key={`${d.scheduleId}-${d.serviceDate}`}
                board={board.data!}
                departure={d}
                organizationId={organizationId}
                online={online}
                onChanged={() => void reload()}
              />
            ))}
          </>
        ) : (
          <Body muted>No hay salidas programadas este día.</Body>
        )
      ) : null}
    </Screen>
  );
}
