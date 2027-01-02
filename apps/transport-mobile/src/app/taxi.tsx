import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  Field,
  Heading,
  ListGroup,
  ListItem,
  LiveMap,
  LoadError,
  Notice,
  PageTitle,
  Row,
  Screen,
  Segmented,
  sendSosWithRetry,
  SkeletonList,
  Subheading,
  useApi,
  useAuth,
  useEventStream,
  usePolling,
  userMessage,
} from '@vtp/mobile-core';
import {
  DRIVER_RATING_MIN_COUNT,
  DRIVER_RATING_WARN_BELOW,
  EMERGENCY_PHONE,
  INTL_LOCALES,
  formatMoney,
  localPhone,
  vehicleName,
  type Currency,
  type DriverTaxiBoard,
  type OperatorTaxiRide,
  type TaxiRequest,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Alert, Linking, RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';
import { AnnounceCard } from '@/components/announce-card';
import { RatePassengerCard } from '@/components/rate-passenger-card';
import { RouteLine } from '@/components/trip-timeline';
import { feedback } from '@/lib/feedback';
import { parseFare, requestSummary, rideEnds, feesNotice } from '@/lib/taxi-board';
import { useDriverLocation } from '@/lib/use-driver-location';
import { useOwnPosition } from '@/lib/use-own-position';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * New requests and the current ride's status are reloaded this often while there is no live
 * connection; with it open (ADR-298) the server says when the board changed and this is a safety net.
 */
const POLL_MS = 5000;
const STREAM_POLL_MS = 60_000;
const CURRENCY_OPTIONS = [
  { value: 'USD', label: 'US$' },
  { value: 'VES', label: 'Bs.' },
] as const satisfies readonly { value: Currency; label: string }[];

/** Taxi drivers: take a request at the terminal, then pick up and drop off the passenger. */
export default function TaxiScreen() {
  const { api } = useAuth();
  const { t, locale, shared } = useT();
  const intl = INTL_LOCALES[locale];
  const board = useApi<DriverTaxiBoard>('/me/taxi');
  const { reload } = board;
  useRefreshOnFocus(reload, 0);
  const [taking, setTaking] = useState<string | null>(null);
  const [moreOptions, setMoreOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickupCode, setPickupCode] = useState('');
  // The ride just finished, to rate its passenger (ADR-073).
  const [finished, setFinished] = useState<OperatorTaxiRide | null>(null);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Pause polling while the driver is filling in the fare, with the app in the background or
  // with another screen on top (it kept asking every 5 seconds, using data and battery).
  const streaming = useEventStream('/me/taxi/stream', (event) => {
    const kind = (event.data as { kind?: string } | null)?.kind;
    if (kind === 'ready' || kind === 'changed') void reload();
  });
  usePolling(reload, streaming ? STREAM_POLL_MS : POLL_MS, !taking);

  const run = async <T,>(action: () => Promise<T>, success: string): Promise<T | undefined> => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      setMessage({ tone: 'success', text: success });
      feedback('success');
      setTaking(null);
      return result;
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
      feedback('error');
      return undefined;
    } finally {
      setBusy(false);
      await reload();
    }
  };

  const step = (
    ride: OperatorTaxiRide,
    name: 'pickup' | 'complete' | 'release' | 'no-show',
    text: string,
    body?: { feesCollected: boolean } | { pickupCode: string },
  ) =>
    run(
      () =>
        api.request<OperatorTaxiRide>(`/me/taxi/rides/${ride.id}/${name}`, {
          method: 'POST',
          ...(body ? { body } : {}),
        }),
      text,
    );

  const goOnline = (online: boolean) =>
    run(
      () => api.request('/me/taxi/availability', { method: 'PUT', body: { online } }),
      online ? t.taxi.connected : t.taxi.disconnected,
    );
  /** Asks before the two steps that cost the driver or the passenger money, with what happens. */
  const confirmStep = (
    ride: OperatorTaxiRide,
    name: 'release' | 'no-show',
    title: string,
    hint: string,
    done: string,
  ) => {
    setMoreOptions(false);
    Alert.alert(title, hint, [
      { text: t.taxi.back, style: 'cancel' },
      { text: title, style: 'destructive', onPress: () => void step(ride, name, done) },
    ]);
  };

  const data = board.data;
  const current = data?.current;
  // While online, the phone shares its location: nearby requests come first (ADR-041).
  const location = useDriverLocation(!!data?.online);
  // The map of the ride: the driver (this phone) and the passenger, while the ride is going on.
  const me = useOwnPosition(current?.status === 'accepted' || current?.status === 'in_progress');

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={board.loading} onRefresh={() => void reload()} />}
    >
      {board.error ? (
        <LoadError onRetry={board.reload} loading={board.loading}>
          {board.error.userMessage}
        </LoadError>
      ) : null}
      <Notice message={message} />
      {board.loading && !data ? <SkeletonList count={2} /> : null}
      {data?.suspension ? (
        // Suspended for low ratings (ADR-044): no lines to drive for until the team reviews it.
        <Banner tone="error">
          {t.taxi.suspended(
            data.suspension.average !== null ? data.suspension.average.toLocaleString(intl) : null,
          )}
        </Banner>
      ) : null}
      {data && data.rating.count > 0 ? (
        <Body muted>
          {t.taxi.rating(data.rating.average?.toLocaleString(intl) ?? '', data.rating.count)}
          {data.rating.count >= DRIVER_RATING_MIN_COUNT &&
          (data.rating.average ?? 5) < DRIVER_RATING_WARN_BELOW
            ? t.taxi.ratingDropping
            : ''}
        </Body>
      ) : null}
      {finished ? <RatePassengerCard ride={finished} onDone={() => setFinished(null)} /> : null}
      {data && data.lines.length > 0 ? (
        // "En línea" / "Desconectado": only online drivers see, take and hear about requests.
        <Card>
          <Row>
            <Subheading>{data.online ? t.taxi.online : t.taxi.offline}</Subheading>
            <Badge
              label={data.online ? t.taxi.online : t.taxi.offline}
              tone={data.online ? 'success' : 'neutral'}
            />
          </Row>
          <Body muted>{data.online ? t.taxi.onlineHint : t.taxi.offlineHint}</Body>
          {data.online && (location === 'denied' || location === 'unavailable') ? (
            <Banner tone="warning">{t.taxi.enableLocation}</Banner>
          ) : null}
          <Button
            title={data.online ? t.taxi.disconnect : t.taxi.connect}
            variant={data.online ? 'outline' : 'primary'}
            size={data.online ? 'default' : 'large'}
            loading={busy}
            onPress={() => void goOnline(!data.online)}
          />
        </Card>
      ) : null}
      {data && !data.suspension && data.lines.length ? <AnnounceCard /> : null}
      {current ? (
        <>
          <Heading>{t.taxi.yourRide}</Heading>
          <Card>
            <Row>
              <Subheading>
                {[current.passenger.firstName, current.passenger.lastName]
                  .filter(Boolean)
                  .join(' ') || t.taxi.passenger}
              </Subheading>
              <Badge label={shared.taxiRideStatus[current.status]} tone="success" />
            </Row>
            <RouteLine {...rideEnds(current)} />
            {current.passenger.phone ? (
              <Button
                title={`${t.taxi.call} · ${localPhone(current.passenger.phone)}`}
                accessibilityLabel={`${t.taxi.call}: ${localPhone(current.passenger.phone)}`}
                variant="outline"
                icon="call-outline"
                onPress={() => void Linking.openURL(`tel:${current.passenger.phone}`)}
              />
            ) : null}
            {current.passengerLocation ? (
              <>
                <LiveMap
                  label={t.taxi.rideMap}
                  centerLabel={t.taxi.centerMap}
                  height={220}
                  markers={[
                    ...(me ? [{ id: 'me', ...me, title: t.taxi.you }] : []),
                    {
                      id: 'passenger',
                      ...current.passengerLocation,
                      title: t.taxi.passenger,
                      pin: '#16a34a',
                    },
                  ]}
                />
                <Button
                  title={t.taxi.directions}
                  variant="secondary"
                  onPress={() => {
                    const { latitude, longitude } = current.passengerLocation!;
                    void Linking.openURL(
                      `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`,
                    );
                  }}
                />
              </>
            ) : null}
            <Body muted>
              {t.taxi.people(current.passengers)}
              {current.notes ? ` · ${current.notes}` : ''}
            </Body>
            <Body muted>
              {t.taxi.fareLine(
                vehicleName(current.vehicle),
                formatMoney(current.fare.amount, current.fare.currency, locale),
              )}
            </Body>
            {feesNotice(current.feesDue, locale) ? (
              <Banner tone="warning">{feesNotice(current.feesDue, locale)}</Banner>
            ) : null}
            {current.paidWithPack ? <Banner tone="info">{t.taxi.paidWithPack}</Banner> : null}
            {current.status === 'accepted' ? (
              <>
                {/* Paid with a pack: the passenger tells the code shown in their app. */}
                {current.paidWithPack ? (
                  <Field
                    label={t.taxi.passengerCode}
                    placeholder={t.taxi.codePlaceholder}
                    value={pickupCode}
                    onChangeText={setPickupCode}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                ) : null}
                <Button
                  title={t.taxi.onBoard}
                  size="large"
                  loading={busy}
                  disabled={current.paidWithPack && !/^\d{4}$/.test(pickupCode)}
                  onPress={() =>
                    void step(
                      current,
                      'pickup',
                      t.taxi.goodTrip,
                      current.paidWithPack ? { pickupCode } : undefined,
                    )
                  }
                />
                <Button
                  variant="link"
                  title={t.taxi.more}
                  icon={moreOptions ? 'chevron-up' : 'chevron-down'}
                  onPress={() => setMoreOptions(!moreOptions)}
                />
                {moreOptions ? (
                  <ListGroup>
                    <ListItem
                      icon="person-remove-outline"
                      title={t.taxi.noShow}
                      subtitle={t.taxi.noShowHint}
                      onPress={() =>
                        confirmStep(
                          current,
                          'no-show',
                          t.taxi.noShow,
                          t.taxi.noShowHint,
                          t.taxi.noShowDone,
                        )
                      }
                    />
                    <ListItem
                      icon="return-up-back-outline"
                      tone="danger"
                      title={t.taxi.release}
                      onPress={() =>
                        confirmStep(
                          current,
                          'release',
                          t.taxi.release,
                          t.taxi.releaseHint,
                          t.taxi.released,
                        )
                      }
                    />
                  </ListGroup>
                ) : null}
              </>
            ) : (
              <>
                <Button
                  title={current.feesDue.length ? t.taxi.finishFee : t.taxi.finish}
                  size="large"
                  loading={busy}
                  onPress={() =>
                    void step(current, 'complete', t.taxi.finished).then((ride) => {
                      if (ride?.canRatePassenger) setFinished(ride);
                    })
                  }
                />
                {/* The passenger did not pay the earlier fee: it stays owed, the line owes nothing. */}
                {current.feesDue.length ? (
                  <Button
                    variant="secondary"
                    title={t.taxi.finishNoFee}
                    disabled={busy}
                    onPress={() =>
                      void step(current, 'complete', t.taxi.finishedNoFee, { feesCollected: false })
                    }
                  />
                ) : null}
              </>
            )}
            {/* The emergency button (ADR-043): calls 911 and alerts the VTP team. */}
            <Button
              variant="danger"
              title={t.taxi.emergency}
              disabled={busy}
              onPress={() =>
                Alert.alert(t.taxi.inDanger, t.taxi.sosBody(EMERGENCY_PHONE), [
                  { text: t.taxi.cancel, style: 'cancel' },
                  {
                    text: t.taxi.callAndNotify(EMERGENCY_PHONE),
                    style: 'destructive',
                    onPress: () => {
                      void Linking.openURL(`tel:${EMERGENCY_PHONE}`);
                      // No signal: keep trying for a while (ADR-095).
                      void (async () => {
                        try {
                          const sent = await sendSosWithRetry(
                            () =>
                              api.request(`/me/taxi/rides/${current.id}/sos`, { method: 'POST' }),
                            {
                              onWaiting: () =>
                                setMessage({
                                  tone: 'warning',
                                  text: t.taxi.sosWaiting(EMERGENCY_PHONE),
                                }),
                            },
                          ).done;
                          setMessage(
                            sent
                              ? {
                                  tone: 'success',
                                  text: t.taxi.sosSent,
                                }
                              : {
                                  tone: 'error',
                                  text: t.taxi.sosFailed(EMERGENCY_PHONE),
                                },
                          );
                        } catch (e) {
                          setMessage({ tone: 'error', text: userMessage(e) });
                        }
                      })();
                    },
                  },
                ])
              }
            />
          </Card>
        </>
      ) : null}
      {data?.upcoming.length ? (
        <>
          <Heading>{t.taxi.scheduled}</Heading>
          {data.upcoming.map((ride) => (
            <Card key={ride.id}>
              <RouteLine {...rideEnds(ride)} />
              <Body muted>{requestSummary(ride, undefined, locale)}</Body>
              <Body muted>
                {[ride.passenger.firstName, ride.passenger.lastName].filter(Boolean).join(' ') ||
                  t.taxi.passenger}
                {ride.passenger.phone ? ` · ${localPhone(ride.passenger.phone)}` : ''} ·{' '}
                {formatMoney(ride.fare.amount, ride.fare.currency, locale)}
              </Body>
            </Card>
          ))}
        </>
      ) : null}
      {!current && data ? (
        <>
          <PageTitle title={t.taxi.requests} />
          {data.lines.length === 0 ? (
            <EmptyState
              icon="lock-closed-outline"
              title={t.taxi.noLinesTitle}
              hint={t.taxi.noLines}
            />
          ) : !data.online ? (
            <EmptyState
              icon="cloud-offline-outline"
              title={t.taxi.offline}
              hint={t.taxi.youAreOffline}
              actionTitle={t.taxi.connect}
              onAction={() => void goOnline(true)}
            />
          ) : data.requests.length === 0 ? (
            <EmptyState
              icon="car-outline"
              title={t.taxi.noRequestsTitle}
              hint={t.taxi.noRequests}
            />
          ) : (
            data.requests.map((request) => (
              <RequestCard
                key={request.id}
                request={request}
                board={data}
                open={taking === request.id}
                busy={busy}
                onOpen={() => {
                  setMessage(null);
                  setTaking(taking === request.id ? null : request.id);
                }}
                onAccept={(body) =>
                  run(
                    () =>
                      api.request(`/me/taxi/rides/${request.id}/accept`, { method: 'POST', body }),
                    t.taxi.taken,
                  )
                }
              />
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}

function RequestCard({
  request,
  board,
  open,
  busy,
  onOpen,
  onAccept,
}: {
  request: TaxiRequest;
  board: DriverTaxiBoard;
  open: boolean;
  busy: boolean;
  onOpen: () => void;
  onAccept: (body: {
    organizationId: string;
    vehicleId: string;
    fareAmount?: string;
    fareCurrency?: Currency;
  }) => Promise<void>;
}) {
  const { t, locale } = useT();
  const intl = INTL_LOCALES[locale];
  const [lineId, setLineId] = useState(board.lines[0]?.organization.id ?? '');
  const line = board.lines.find((l) => l.organization.id === lineId) ?? board.lines[0];
  const [vehicleId, setVehicleId] = useState(line?.vehicles[0]?.id ?? '');
  const [fare, setFare] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const amount = parseFare(fare);
  // Stretch rides cost the line's fixed fare for the stretch: nothing to type (ADR-028).
  const fixedFare = request.kind === 'stretch';
  const vehicle = line?.vehicles.find((v) => v.id === vehicleId) ?? line?.vehicles[0];
  const quick = fixedFare && board.lines.length === 1 && line?.vehicles.length === 1;

  return (
    <Card>
      <RouteLine {...rideEnds(request)} />
      <Body muted>
        {requestSummary(request, undefined, locale)}
        {request.distanceKm !== null ? t.taxi.away(request.distanceKm.toLocaleString(intl)) : ''}
      </Body>
      {request.paidWithPack ? <Badge label={t.taxi.paidPack} tone="success" /> : null}
      {feesNotice(request.feesDue, locale) ? (
        <Body muted>{feesNotice(request.feesDue, locale)}</Body>
      ) : null}
      {request.passengerFirstName || request.notes ? (
        <Body muted>
          {[
            request.passengerFirstName,
            request.passengerRating?.average
              ? `★ ${request.passengerRating.average.toLocaleString(intl)}`
              : null,
            request.notes,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Body>
      ) : null}
      {open && line ? (
        <>
          {board.lines.length > 1 ? (
            <Segmented
              label={t.taxi.line}
              options={board.lines.map((l) => ({
                value: l.organization.id,
                label: l.organization.tradeName ?? l.organization.legalName,
              }))}
              value={line.organization.id}
              onChange={(id) => {
                setLineId(id);
                setVehicleId(
                  board.lines.find((l) => l.organization.id === id)?.vehicles[0]?.id ?? '',
                );
              }}
            />
          ) : null}
          {line.vehicles.length ? (
            <Segmented
              label={t.taxi.vehicle}
              options={line.vehicles.map((v) => ({ value: v.id, label: v.plate }))}
              value={vehicle!.id}
              onChange={setVehicleId}
            />
          ) : (
            <Banner tone="warning">{t.taxi.noVehicles}</Banner>
          )}
          {fixedFare ? (
            <Body muted>{t.taxi.fixedFare}</Body>
          ) : (
            <>
              <Segmented
                label={t.taxi.currency}
                options={CURRENCY_OPTIONS}
                value={currency}
                onChange={setCurrency}
              />
              <Field
                label={t.taxi.fare}
                placeholder="8,00"
                keyboardType="decimal-pad"
                value={fare}
                onChangeText={setFare}
                error={fare && !amount ? t.taxi.fareError : undefined}
              />
            </>
          )}
          <Button
            title={t.taxi.takeRide}
            size="large"
            loading={busy}
            disabled={(!fixedFare && !amount) || !vehicle}
            onPress={() =>
              void onAccept({
                organizationId: line.organization.id,
                vehicleId: vehicle!.id,
                ...(fixedFare ? {} : { fareAmount: amount!, fareCurrency: currency }),
              })
            }
          />
          <Button variant="link" title={t.taxi.cancel} onPress={onOpen} />
        </>
      ) : (
        <Button
          size="large"
          title={t.taxi.take}
          disabled={busy}
          onPress={
            // One line, one vehicle and a fixed fare: nothing to choose, so one tap takes it.
            quick
              ? () =>
                  void onAccept({ organizationId: line!.organization.id, vehicleId: vehicle!.id })
              : onOpen
          }
        />
      )}
    </Card>
  );
}
