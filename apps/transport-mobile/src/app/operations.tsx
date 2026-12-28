import {
  TRANSPORT_MODE_LABELS,
  daysBetween,
  localTime,
  todayInVenezuela,
  type CancelDepartureResult,
  type SetDepartureDelayResult,
  type DispatchBoard,
  type DispatchDeparture,
  type MovePassengersResult,
  type SetServiceNoticeResult,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  PageTitle,
  Notice,
  Row,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useToast,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl } from 'react-native';
import { SavedAt } from '@/lib/saved-at';
import { useShowMore } from '@/lib/show-more';
import { confirmSensitive } from '@/lib/sensitive-access';
import { InitialTile, TripTimeline } from '@/components/trip-timeline';
import {
  departureState,
  driverName,
  fittingVehicles,
  routeEnds,
  shiftDate,
} from '@/lib/dispatch-board';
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

type Panel = 'assign' | 'move' | 'cancel' | 'notice' | 'delay' | null;

/** "Sale con retraso" (ADR-142): tells ticket holders the departure leaves late, or on time again. */
function DelayPanel({
  departure,
  organizationId,
  onDone,
}: {
  departure: DispatchDeparture;
  organizationId: string;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const toast = useToast();
  const [minutes, setMinutes] = useState(String(departure.delay?.minutes ?? 30));
  const [reason, setReason] = useState(departure.delay?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = Number(minutes);
  const valid = Number.isInteger(value) && (value === 0 || (value >= 5 && value <= 240));

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.request<SetDepartureDelayResult>(
        `/organizations/${organizationId}/dispatch/delay`,
        {
          method: 'POST',
          body: { tripId: departure.tripId, minutes: value, reason: reason.trim() || null },
        },
      );
      toast.show(`${result.notified} pasajeros avisados.`, 'success');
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
      <Field
        label="Minutos de retraso"
        value={minutes}
        onChangeText={setMinutes}
        keyboardType="number-pad"
        maxLength={3}
        hint="Entre 5 y 240. Pon 0 para volver a la hora normal."
      />
      <Field label="Motivo (opcional)" value={reason} onChangeText={setReason} maxLength={200} />
      <Button
        title="Avisar a los pasajeros"
        loading={busy}
        disabled={!valid}
        onPress={() => void send()}
      />
    </>
  );
}

/** Passengers to another departure of the same route and day (a backup car, ADR-055). */
function MovePanel({
  board,
  departure,
  organizationId,
  onDone,
}: {
  board: DispatchBoard;
  departure: DispatchDeparture;
  organizationId: string;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const targets = board.departures.filter(
    (d) =>
      d.route.id === departure.route.id &&
      d.scheduleId !== departure.scheduleId &&
      !d.cancellation &&
      !d.departedAt,
  );
  const [target, setTarget] = useState(targets[0]?.scheduleId ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.request<MovePassengersResult>(
        `/organizations/${organizationId}/dispatch/move`,
        {
          method: 'POST',
          body: {
            fromTripId: departure.tripId,
            scheduleId: target,
            serviceDate: departure.serviceDate,
          },
        },
      );
      const skipped = result.skipped.length
        ? ` ${result.skipped.length} no se pudieron pasar.`
        : '';
      setMessage({ tone: 'success', text: `Se pasaron ${result.moved} reservas.${skipped}` });
      onDone();
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!departure.tripId) return <Body muted>Esta salida aún no tiene pasajeros.</Body>;
  if (!targets.length) return <Body muted>No hay otra salida de esta ruta ese día.</Body>;
  return (
    <>
      <Notice message={message} />
      <Segmented
        label="Pasar los pasajeros a"
        options={targets.map((d) => ({ value: d.scheduleId, label: localTime(d.departsAt) }))}
        value={target}
        onChange={setTarget}
      />
      <Button
        title="Pasar pasajeros"
        loading={busy}
        onPress={() =>
          Alert.alert('Pasar pasajeros', 'Se avisa a los pasajeros y nadie paga de nuevo.', [
            { text: 'Volver', style: 'cancel' },
            { text: 'Pasar', onPress: () => void run() },
          ])
        }
      />
    </>
  );
}

/** Cancels the departure: every booking is released and the paid ones refunded. */
function CancelPanel({
  departure,
  organizationId,
  onDone,
}: {
  departure: DispatchDeparture;
  organizationId: string;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = reason.trim().length >= 5;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request<CancelDepartureResult>(`/organizations/${organizationId}/dispatch/cancel`, {
        method: 'POST',
        body: {
          scheduleId: departure.scheduleId,
          serviceDate: departure.serviceDate,
          reason: reason.trim(),
        },
      });
      onDone();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // With paid seats it also asks for the fingerprint or PIN: it refunds money and cannot be undone.
  const confirmThenRun = async () => {
    if (departure.soldSeats > 0) {
      const ok = await confirmSensitive('Confirma que eres tú para cancelar la salida', {
        fresh: true,
      });
      if (!ok) {
        setError('No se confirmó con la huella o el PIN. La salida sigue activa.');
        return;
      }
    }
    await run();
  };

  return (
    <>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Field
        label="Motivo (lo ven los pasajeros)"
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        hint="Mínimo 5 letras."
      />
      <Button
        title="Cancelar la salida"
        variant="secondary"
        loading={busy}
        disabled={!valid}
        onPress={() =>
          Alert.alert(
            'Cancelar la salida',
            'Se cancelan todas las reservas y lo pagado se devuelve completo. No se puede deshacer.',
            [
              { text: 'Volver', style: 'cancel' },
              {
                text: 'Cancelar salida',
                style: 'destructive',
                onPress: () => void confirmThenRun(),
              },
            ],
          )
        }
      />
    </>
  );
}

/** "Sin servicio" on the whole route (ADR-058), or back to normal. */
function NoticePanel({
  departure,
  organizationId,
  onDone,
}: {
  departure: DispatchDeparture;
  organizationId: string;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const send = async (value: string | null) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.request<SetServiceNoticeResult>(
        `/organizations/${organizationId}/dispatch/service-notice`,
        { method: 'POST', body: { routeId: departure.route.id, reason: value } },
      );
      setMessage({
        tone: 'success',
        text: value
          ? `Aviso publicado. Se avisó a ${result.notified} pasajeros.`
          : 'Servicio normal.',
      });
      onDone();
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Notice message={message} />
      <Field
        label={`Por qué ${departure.route.name} no sale`}
        value={reason}
        onChangeText={setReason}
        maxLength={200}
        hint="De 5 a 200 letras. Lo ven los pasajeros."
      />
      <Button
        title="Avisar «sin servicio»"
        loading={busy}
        disabled={reason.trim().length < 5}
        onPress={() => void send(reason.trim())}
      />
      <Button
        variant="secondary"
        title="Volver al servicio normal"
        disabled={busy}
        onPress={() => void send(null)}
      />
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
  const [panel, setPanel] = useState<Panel>(null);
  const state = departureState(departure);
  const ends = routeEnds(departure.route.name);
  const editable = !departure.cancellation && !departure.departedAt;
  const done = () => {
    setPanel(null);
    onChanged();
  };
  const toggle = (next: Exclude<Panel, null>) => setPanel(panel === next ? null : next);
  return (
    <Card>
      <Row>
        <InitialTile name={departure.route.name} />
        <Body>{TRANSPORT_MODE_LABELS[departure.mode]}</Body>
        <Badge label={state.label} tone={state.tone} />
      </Row>
      <TripTimeline
        departs={localTime(departure.departsAt)}
        arrives={localTime(departure.arrivesAt)}
        from={ends.from}
        to={ends.to}
        extraDays={daysBetween(departure.departsAt, departure.arrivesAt)}
      />
      <Body muted>
        {departure.soldSeats}/{departure.capacity} vendidos
        {departure.heldSeats ? ` · ${departure.heldSeats} apartados` : ''}
      </Body>
      <Body muted>
        {departure.vehicle ? departure.vehicle.plate : 'Sin vehículo'} ·{' '}
        {departure.driver ? driverName(departure.driver) : 'Sin conductor'}
      </Body>
      {departure.cancellation ? <Body muted>{departure.cancellation.reason}</Body> : null}
      {editable && online ? (
        <>
          <Row>
            <Button
              variant="secondary"
              title={departure.vehicle && departure.driver ? 'Cambiar' : 'Asignar'}
              onPress={() => toggle('assign')}
            />
            <Button variant="secondary" title="Pasar pasajeros" onPress={() => toggle('move')} />
          </Row>
          <Row>
            <Button variant="secondary" title="Cancelar salida" onPress={() => toggle('cancel')} />
            <Button variant="secondary" title="Sin servicio" onPress={() => toggle('notice')} />
          </Row>
          {departure.tripId ? (
            <Button
              variant="secondary"
              title={departure.delay ? `Retraso: ${departure.delay.minutes} min` : 'Avisar retraso'}
              onPress={() => toggle('delay')}
            />
          ) : null}
          {panel === 'assign' ? (
            <AssignPanel
              board={board}
              departure={departure}
              organizationId={organizationId}
              online={online}
              onDone={done}
            />
          ) : null}
          {panel === 'move' ? (
            <MovePanel
              board={board}
              departure={departure}
              organizationId={organizationId}
              onDone={done}
            />
          ) : null}
          {panel === 'cancel' ? (
            <CancelPanel departure={departure} organizationId={organizationId} onDone={done} />
          ) : null}
          {panel === 'delay' && departure.tripId ? (
            <DelayPanel departure={departure} organizationId={organizationId} onDone={done} />
          ) : null}
          {panel === 'notice' ? (
            <NoticePanel departure={departure} organizationId={organizationId} onDone={done} />
          ) : null}
        </>
      ) : editable ? (
        <Body muted>Para cambiar la salida necesitas señal.</Body>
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
  const list = useShowMore(board.data?.departures);

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={board.loading} onRefresh={() => void reload()} />}
    >
      <PageTitle title="Salidas del día" subtitle={name} />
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
            {list.visible.map((d) => (
              <DepartureCard
                key={`${d.scheduleId}-${d.serviceDate}`}
                board={board.data!}
                departure={d}
                organizationId={organizationId}
                online={online}
                onChanged={() => void reload()}
              />
            ))}
            {list.hidden > 0 ? (
              <Button
                variant="secondary"
                title={`Ver ${Math.min(list.hidden, 20)} más (${list.hidden} ocultas)`}
                onPress={list.more}
              />
            ) : null}
          </>
        ) : (
          <Body muted>No hay salidas programadas este día.</Body>
        )
      ) : null}
    </Screen>
  );
}
