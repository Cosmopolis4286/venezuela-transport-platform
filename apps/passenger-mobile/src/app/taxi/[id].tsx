import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Heading,
  PageTitle,
  Screen,
  Segmented,
  sendSosWithRetry,
  Subheading,
  useApi,
  useAuth,
  useEventStream,
  usePolling,
  userMessage,
  webUrl,
} from '@vtp/mobile-core';
import {
  EMERGENCY_PHONE,
  formatMoney,
  longDate,
  networkClock,
  taxiRideHint,
  toNetworkIso,
  vehicleName,
  type RateTaxiRideRequest,
  type SafetyIncident,
  type ShareTaxiRideResponse,
  type TaxiRide,
} from '@vtp/shared-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, RefreshControl, Share } from 'react-native';
import { DriverMap } from '@/components/driver-map';
import { useFeeTotal } from '@/components/pending-fees';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { LineReviewCard } from '@/components/line-review-card';
import { RideAlternatives } from '@/components/ride-alternatives';
import { driverLine, isOpenRide, ridePlace } from '@/lib/taxi';
import { safeRouteId } from '@/lib/route-id';
import { formatClock, useSecondsLeft } from '@/lib/use-countdown';

const STARS = (['1', '2', '3', '4', '5'] as const).map((value) => ({
  value,
  label: '★'.repeat(Number(value)),
}));

/**
 * While the ride is open without a live connection, it is reloaded this often to show the taxi as
 * soon as one takes it. With the connection open (ADR-298) the server says when something changed
 * and this is only a safety net.
 */
const POLL_MS = 5000;
const STREAM_POLL_MS = 60_000;

const TONES = {
  requested: 'warning',
  accepted: 'success',
  in_progress: 'success',
  completed: 'neutral',
  cancelled: 'danger',
  expired: 'danger',
} as const;

export default function TaxiRideScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = safeRouteId(params.id) ?? '';
  const { api } = useAuth();
  const { t, shared, locale } = useT();
  const ride = useApi<TaxiRide>(id ? `/me/taxi-rides/${id}` : null);
  const { reload, mutate } = ride;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stars, setStars] = useState<(typeof STARS)[number]['value']>('5');
  const [comment, setComment] = useState('');
  const data = ride.data;
  const open = data ? isOpenRide(data) : false;
  const secondsLeft = useSecondsLeft(data?.status === 'requested' ? data.expiresAt : null);
  // Cancelling a ride a line took is free until then; afterwards it costs a fee (next ride).
  const freeSecondsLeft = useSecondsLeft(
    data?.status === 'accepted' ? data.freeCancellationUntil : null,
  );
  const lateSecondsLeft = useSecondsLeft(
    data?.status === 'accepted' ? data.lateCancellationEndsAt : null,
  );
  const feesDue = useFeeTotal(data?.feesDue ?? []);
  const lateFee = data?.lateCancellationFee
    ? formatMoney(data.lateCancellationFee.amount, data.lateCancellationFee.currency, locale)
    : null;

  // The ride and the driver coming for it push their changes (ADR-298); polling is the fallback.
  const streaming = useEventStream(open && id ? `/me/taxi-rides/${id}/stream` : null, (event) => {
    const kind = (event.data as { kind?: string } | null)?.kind;
    if (kind === 'ready' || kind === 'changed') void reload();
  });
  usePolling(reload, streaming ? STREAM_POLL_MS : POLL_MS, open);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      mutate(await api.request<TaxiRide>(`/me/taxi-rides/${id}/cancel`, { method: 'POST' }));
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Safety (ADR-043): a link for people the passenger trusts, and the emergency button.
  const [sosSent, setSosSent] = useState(false);
  const [sosWaiting, setSosWaiting] = useState(false);
  const sosJob = useRef<{ cancel: () => void } | null>(null);
  useEffect(() => () => sosJob.current?.cancel(), []);
  const share = async () => {
    setError(null);
    try {
      const { path } = await api.request<ShareTaxiRideResponse>(`/me/taxi-rides/${id}/share`, {
        method: 'POST',
      });
      await Share.share({ message: t.taxi.shareMessage(webUrl(path, locale)) });
    } catch (e) {
      setError(userMessage(e));
    }
  };
  const answerCheckin = async () => {
    setError(null);
    try {
      ride.mutate(await api.request<TaxiRide>(`/me/taxi-rides/${id}/checkin`, { method: 'POST' }));
    } catch (e) {
      setError(userMessage(e));
    }
  };
  const emergency = () =>
    Alert.alert(t.taxi.sosTitle, t.taxi.sosBody(EMERGENCY_PHONE), [
      { text: t.taxi.sosCancel, style: 'cancel' },
      {
        text: t.taxi.sosConfirm(EMERGENCY_PHONE),
        style: 'destructive',
        onPress: () => {
          void Linking.openURL(`tel:${EMERGENCY_PHONE}`);
          // No signal: keep trying for a while and say what to do meanwhile (ADR-095).
          const job = sendSosWithRetry(
            () => api.request<SafetyIncident>(`/me/taxi-rides/${id}/sos`, { method: 'POST' }),
            { onWaiting: () => setSosWaiting(true) },
          );
          sosJob.current = job;
          job.done
            .then((sent) => {
              setSosWaiting(false);
              if (sent) setSosSent(true);
            })
            .catch((e: unknown) => {
              setSosWaiting(false);
              setError(userMessage(e));
            });
        },
      },
    ]);

  const rate = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: RateTaxiRideRequest = {
        rating: Number(stars),
        comment: comment.trim() || undefined,
      };
      mutate(await api.request<TaxiRide>(`/me/taxi-rides/${id}/rate`, { method: 'POST', body }));
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!id) return <Redirect href="/taxi" />;
  return (
    <Screen
      refreshControl={<RefreshControl refreshing={ride.loading} onRefresh={() => void reload()} />}
    >
      {ride.error ? (
        <LoadError loading={ride.loading} onRetry={reload}>
          {ride.error.userMessage}
        </LoadError>
      ) : null}
      {data ? (
        <>
          <PageTitle title={ridePlace(data, t, shared)} />
          {data.scheduledFor ? (
            <Body>
              {t.ride.scheduled(
                `${longDate(toNetworkIso(data.scheduledFor), locale)}, ${networkClock(data.scheduledFor)}`,
              )}
            </Body>
          ) : null}
          <Badge label={shared.taxiRideStatus[data.status]} tone={TONES[data.status]} />
          <Body>{taxiRideHint(data, locale)}</Body>
          {data.tripPack ? (
            <Banner tone="success">{t.ride.paidWithPack(data.tripPack.code)}</Banner>
          ) : null}
          {data.checkinDue ? (
            <Card>
              <Subheading>{t.taxi.checkinTitle}</Subheading>
              <Body>{t.taxi.checkinBody}</Body>
              <Button title={t.taxi.checkinOk} onPress={() => void answerCheckin()} />
            </Card>
          ) : null}
          {data.pickupCode && data.status === 'accepted' ? (
            <Card>
              <Subheading>{t.ride.pickupCode}</Subheading>
              <Heading>{data.pickupCode.split('').join(' ')}</Heading>
              <Body muted>{t.ride.pickupCodeHint}</Body>
            </Card>
          ) : null}
          {/* A ride booked for later has no countdown worth showing. */}
          {data.status === 'requested' && !data.scheduledFor ? (
            <Body muted>{t.taxi.waitsFor(formatClock(secondsLeft))}</Body>
          ) : null}

          {data.vehicle ? (
            <Card>
              <Subheading>
                {data.mode === 'motorcycle' ? t.taxi.yourMoto : t.taxi.yourTaxi}
              </Subheading>
              <Body>{t.taxi.plate(vehicleName(data.vehicle))}</Body>
              {data.vehicleAmenities.length ? (
                <Body muted>
                  {t.booking.vehicleAmenities(
                    data.vehicleAmenities.map((a) => shared.vehicleAmenity[a]).join(' · '),
                  )}
                </Body>
              ) : null}
              <Body>{driverLine(data.driver, t.taxi.driver)}</Body>
              {data.driver?.rating?.average ? (
                <Body muted>{t.reviews.driverAverage(data.driver.rating.average.toFixed(1))}</Body>
              ) : null}
              {data.organization ? (
                <Body muted>{data.organization.tradeName ?? data.organization.legalName}</Body>
              ) : null}
              {data.fare ? (
                <Body>
                  {t.taxi.fare(formatMoney(data.fare.amount, data.fare.currency, locale))}
                </Body>
              ) : null}
              {/* Where the driver is while they come for you (ADR-041). */}
              {data.driverApproach ? (
                <>
                  <DriverMap
                    approach={data.driverApproach}
                    driverLabel={t.taxi.mapDriver}
                    pickupLabel={t.taxi.mapPickup}
                    centerLabel={t.liveMap.center}
                  />
                  <Body>
                    {data.driverApproach.distanceKm !== null &&
                    data.driverApproach.etaMinutes !== null
                      ? t.taxi.approaching(
                          data.driverApproach.distanceKm.toLocaleString(locale),
                          data.driverApproach.etaMinutes,
                        )
                      : t.taxi.onTheWay}
                  </Body>
                  <Body muted>
                    {t.taxi.approachUpdated(networkClock(data.driverApproach.updatedAt))}
                  </Body>
                  <Button
                    variant="link"
                    title={t.taxi.viewOnMap}
                    onPress={() =>
                      void Linking.openURL(
                        `https://www.google.com/maps/search/?api=1&query=${data.driverApproach!.latitude},${data.driverApproach!.longitude}`,
                      )
                    }
                  />
                </>
              ) : null}
            </Card>
          ) : null}

          <Card>
            {data.terminal ? (
              <>
                <Body>
                  {(data.direction === 'from_terminal' ? t.taxi.from : t.taxi.to)(
                    data.terminal.name,
                    data.terminal.city,
                  )}
                </Body>
                <Body muted>
                  {(data.direction === 'from_terminal' ? t.taxi.destination : t.taxi.pickup)(
                    data.address,
                  )}
                </Body>
              </>
            ) : (
              <>
                <Body>
                  {data.from?.name} → {data.to?.name}
                </Body>
                <Body muted>{t.taxi.pickup(data.address)}</Body>
              </>
            )}
            <Body muted>
              {t.taxi.people(data.passengers)}
              {data.notes ? ` · ${data.notes}` : ''}
            </Body>
          </Card>

          {data.status === 'expired' || data.status === 'requested' ? (
            <RideAlternatives ride={data} />
          ) : null}
          {feesDue ? <Banner tone="warning">{t.ride.feesDue(feesDue)}</Banner> : null}
          {data.status === 'accepted' && lateFee && data.freeCancellationUntil ? (
            freeSecondsLeft > 0 ? (
              <Body muted>
                {t.ride.freeCancelUntil(networkClock(data.freeCancellationUntil), lateFee)}
              </Body>
            ) : lateSecondsLeft > 0 ? (
              <Banner tone="warning">{t.ride.lateCancel(lateFee)}</Banner>
            ) : (
              <Body muted>{t.ride.driverLate}</Body>
            )
          ) : null}
          {data.status === 'completed' ? (
            <Card>
              {data.rating ? (
                <Body>{t.taxi.rated(data.rating)}</Body>
              ) : (
                <>
                  <Subheading>{t.taxi.rateTitle}</Subheading>
                  <Segmented
                    label={t.taxi.stars(Number(stars))}
                    options={STARS}
                    value={stars}
                    onChange={setStars}
                  />
                  <Field
                    label={t.taxi.rateComment}
                    value={comment}
                    onChangeText={setComment}
                    maxLength={300}
                  />
                  <Button title={t.taxi.rateSend} loading={busy} onPress={() => void rate()} />
                </>
              )}
            </Card>
          ) : null}
          {data.status === 'completed' && data.organization ? (
            <LineReviewCard
              path={`/me/taxi-rides/${id}/line-review`}
              line={data.organization.tradeName ?? data.organization.legalName}
              status={data.lineReview}
              onDone={reload}
            />
          ) : null}

          {sosWaiting ? <Banner tone="warning">{t.taxi.sosWaiting(EMERGENCY_PHONE)}</Banner> : null}
          {sosSent ? <Banner tone="warning">{t.taxi.sosSent}</Banner> : null}
          {error ? <Banner tone="error">{error}</Banner> : null}
          {data.status === 'accepted' || data.status === 'in_progress' ? (
            <Button variant="danger" title={t.taxi.sos} onPress={emergency} />
          ) : null}
          {open ? (
            <Button variant="secondary" title={t.taxi.share} onPress={() => void share()} />
          ) : null}
          {data.status === 'requested' || data.status === 'accepted' ? (
            <Button
              variant="secondary"
              title={t.taxi.cancel}
              loading={busy}
              onPress={() => void cancel()}
            />
          ) : null}
          {!open ? <Button title={t.taxi.another} onPress={() => router.replace('/taxi')} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
