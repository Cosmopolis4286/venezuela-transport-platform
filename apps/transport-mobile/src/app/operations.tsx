import {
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
  ListGroup,
  ListItem,
  LoadError,
  Notice,
  PageTitle,
  Row,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useToast,
  useColors,
  userMessage,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, View } from 'react-native';
import { useT } from '@/i18n/use-t';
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
  const { t, locale } = useT();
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
        label={t.operations.vehicle}
        options={[
          { value: '', label: t.operations.noneOption },
          ...vehicles.map((v) => ({
            value: v.id,
            label: `${v.plate}${v.documentAlert ? ' ⚠' : ''}`,
          })),
        ]}
        value={vehicleId}
        onChange={setVehicleId}
      />
      <Segmented
        label={t.operations.driver}
        options={[
          { value: '', label: t.operations.noneOption },
          ...board.drivers.map((d) => ({ value: d.userId, label: driverName(d, locale) })),
        ]}
        value={driverId}
        onChange={setDriverId}
      />
      <Button
        title={t.operations.save}
        loading={busy}
        disabled={!online}
        onPress={() => void save()}
      />
      {!online ? <Body muted>{t.operations.needSignalAssign}</Body> : null}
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
  const { t } = useT();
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
      toast.show(t.operations.notified(result.notified), 'success');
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
        label={t.operations.delayMinutes}
        value={minutes}
        onChangeText={setMinutes}
        keyboardType="number-pad"
        maxLength={3}
        hint={t.operations.delayHint}
      />
      <Field
        label={t.operations.optionalReason}
        value={reason}
        onChangeText={setReason}
        maxLength={200}
      />
      <Button
        title={t.operations.notifyPassengers}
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
  const { t } = useT();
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
      setMessage({
        tone: 'success',
        text: t.operations.moved(result.moved, result.skipped.length),
      });
      onDone();
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!departure.tripId) return <Body muted>{t.operations.noPassengers}</Body>;
  if (!targets.length) return <Body muted>{t.operations.noOtherDeparture}</Body>;
  return (
    <>
      <Notice message={message} />
      <Segmented
        label={t.operations.moveTo}
        options={targets.map((d) => ({ value: d.scheduleId, label: localTime(d.departsAt) }))}
        value={target}
        onChange={setTarget}
      />
      <Button
        title={t.operations.move}
        loading={busy}
        onPress={() =>
          Alert.alert(t.operations.move, t.operations.moveBody, [
            { text: t.operations.back, style: 'cancel' },
            { text: t.operations.moveConfirm, onPress: () => void run() },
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
  const { t } = useT();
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
      const ok = await confirmSensitive(t.operations.confirmIdentity, {
        fresh: true,
      });
      if (!ok) {
        setError(t.operations.notConfirmed);
        return;
      }
    }
    await run();
  };

  return (
    <>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Field
        label={t.operations.cancelReason}
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        hint={t.operations.cancelHint}
      />
      <Button
        title={t.operations.cancelTitle}
        variant="danger"
        loading={busy}
        disabled={!valid}
        onPress={() =>
          Alert.alert(t.operations.cancelTitle, t.operations.cancelBody, [
            { text: t.operations.back, style: 'cancel' },
            {
              text: t.operations.cancelConfirm,
              style: 'destructive',
              onPress: () => void confirmThenRun(),
            },
          ])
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
  const { t } = useT();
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
        text: value ? t.operations.noticePublished(result.notified) : t.operations.normalService,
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
        label={t.operations.whyNotLeaving(departure.route.name)}
        value={reason}
        onChangeText={setReason}
        maxLength={200}
        hint={t.operations.noticeHint}
      />
      <Button
        title={t.operations.noService}
        loading={busy}
        disabled={reason.trim().length < 5}
        onPress={() => void send(reason.trim())}
      />
      <Button
        variant="secondary"
        title={t.operations.backToNormal}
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
  const { t, locale, shared } = useT();
  const colors = useColors();
  const [panel, setPanel] = useState<Panel>(null);
  const [menu, setMenu] = useState(false);
  const state = departureState(departure, locale);
  const ends = routeEnds(departure.route.name);
  const editable = !departure.cancellation && !departure.departedAt;
  const done = () => {
    setPanel(null);
    onChanged();
  };
  const toggle = (next: Exclude<Panel, null>) => setPanel(panel === next ? null : next);
  // One entry of the «More actions» list: closes the list and opens that action's panel.
  const choose = (next: Exclude<Panel, null>) => {
    setMenu(false);
    toggle(next);
  };
  return (
    <Card>
      <Row>
        <InitialTile name={departure.route.name} />
        <Body>{shared.transportMode[departure.mode]}</Body>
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
        {t.operations.sold(departure.soldSeats, departure.capacity)}
        {departure.heldSeats ? t.supervision.held(departure.heldSeats) : ''}
      </Body>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 0,
          max: Math.max(1, departure.capacity),
          now: Math.min(departure.soldSeats, departure.capacity),
        }}
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: colors.border,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: `${Math.min(100, Math.max(0, (departure.soldSeats / Math.max(1, departure.capacity)) * 100))}%`,
            height: '100%',
            borderRadius: 4,
            backgroundColor: colors.brand,
          }}
        />
      </View>
      <Body muted>
        {departure.vehicle ? departure.vehicle.plate : t.supervision.noVehicle} ·{' '}
        {departure.driver ? driverName(departure.driver, locale) : t.supervision.noDriver}
      </Body>
      {departure.cancellation ? <Body muted>{departure.cancellation.reason}</Body> : null}
      {editable && online ? (
        <>
          <Row>
            <Button
              variant={departure.vehicle && departure.driver ? 'secondary' : 'primary'}
              title={
                departure.vehicle && departure.driver ? t.operations.change : t.operations.assign
              }
              onPress={() => toggle('assign')}
            />
            <Button
              variant="secondary"
              icon={menu ? 'chevron-up' : 'ellipsis-horizontal'}
              title={t.operations.moreActions}
              onPress={() => setMenu((open) => !open)}
            />
          </Row>
          {menu ? (
            <ListGroup>
              <ListItem
                icon="swap-horizontal"
                title={t.operations.move}
                onPress={() => choose('move')}
              />
              {departure.tripId ? (
                <ListItem
                  icon="time-outline"
                  title={
                    departure.delay
                      ? t.operations.delayButton(departure.delay.minutes)
                      : t.operations.notifyDelay
                  }
                  onPress={() => choose('delay')}
                />
              ) : null}
              <ListItem
                icon="notifications-off-outline"
                tone="warning"
                title={t.operations.noServiceButton}
                onPress={() => choose('notice')}
              />
              <ListItem
                icon="close-circle-outline"
                tone="danger"
                title={t.operations.cancelDeparture}
                onPress={() => choose('cancel')}
              />
            </ListGroup>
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
        <Body muted>{t.operations.needSignalChange}</Body>
      ) : null}
    </Card>
  );
}

/**
 * Operaciones móviles, despacho: the day's departures of a line or terminal and who drives each.
 * Without signal it shows the last copy saved on the phone and cannot assign (ADR-090).
 */
export default function Operations() {
  const { t } = useT();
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
      <PageTitle title={t.operations.title} subtitle={name} />
      <Segmented
        options={[
          { value: 'today', label: t.operations.today },
          { value: 'tomorrow', label: t.operations.tomorrow },
        ]}
        value={day}
        onChange={setDay}
      />
      {board.savedAt ? <SavedAt savedAt={board.savedAt} /> : null}
      {board.error && !board.data ? (
        <LoadError onRetry={board.reload} loading={board.loading}>
          {board.error.userMessage}
        </LoadError>
      ) : null}
      {board.data ? (
        board.data.departures.length ? (
          <>
            <Subheading>{t.operations.count(board.data.departures.length)}</Subheading>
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
                title={t.supervision.showMore(Math.min(list.hidden, 20), list.hidden)}
                onPress={list.more}
              />
            ) : null}
          </>
        ) : (
          <Body muted>{t.operations.none}</Body>
        )
      ) : null}
    </Screen>
  );
}
