import {
  DEPART_EARLY_HOURS,
  daysBetween,
  localTime,
  networkClock,
  type DriverManifest,
  type DriverParcel,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  LoadError,
  Hero,
  Row,
  Screen,
  Subheading,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
  webUrl,
} from '@vtp/mobile-core';
import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, RefreshControl, Share } from 'react-native';
import { useT } from '@/i18n/use-t';
import { feedback } from '@/lib/feedback';
import { InitialTile, TripTimeline } from '@/components/trip-timeline';
import { tripDay, tripFill, tripLoad } from '@/lib/driver-trip';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { tripWithPending } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { pickupList, waitLeft } from '@/lib/pickup';
import { bookingPath, shareMessage } from '@/lib/share-departure';
import { PickupStopCard, PinCheck } from '@/lib/trip-cards';
import { TripClosingCard } from '@/lib/trip-closing-card';
import { useTripPosition } from '@/lib/use-trip-position';
import { SavedAt } from '@/lib/saved-at';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** A driver's trip: when, which vehicle, and who boards and alights at each stop. */
export default function TripScreen() {
  const { t, locale } = useT();
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const manifest = useApi<DriverManifest>(`/me/driving/${encodeURIComponent(tripId)}/passengers`);
  const cargo = useApi<DriverParcel[]>(`/me/driving/${encodeURIComponent(tripId)}/parcels`);
  useRefreshOnFocus(manifest.reload, 0);
  useRefreshOnFocus(cargo.reload, 0);
  const user = useCurrentUser();
  const outbox = useOutbox();
  const trip = manifest.data ? tripWithPending(manifest.data, outbox.pending) : undefined;
  const { api } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Llegué" said without signal: the countdown runs here anyway (ADR-052).
  const [localArrivals, setLocalArrivals] = useState<Record<string, string>>({});
  const [arriving, setArriving] = useState<string | null>(null);
  const [notices, setNotices] = useState<Record<string, string>>({});
  const arrivals: Record<string, string> = { ...localArrivals };
  for (const stop of trip?.stops ?? []) if (stop.arrivedAt) arrivals[stop.id] = stop.arrivedAt;
  // Ticks every second while a wait counts down.
  const [now, setNow] = useState(() => Date.now());
  const counting = Object.values(arrivals).some((at) => waitLeft(at, now) > 0);
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  const arrive = async (stopId: string) => {
    setArriving(stopId);
    const at = new Date().toISOString();
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/stops/${stopId}/arrived`, {
          method: 'POST',
        }),
      );
      feedback('success');
      setNotices((n) => ({ ...n, [stopId]: t.tripScreen.notice }));
      await manifest.reload();
    } catch (e) {
      setNotices((n) => ({
        ...n,
        [stopId]: noSignal(e) ? t.tripScreen.noSignalArrive : userMessage(e),
      }));
      if (noSignal(e)) setLocalArrivals((a) => ({ ...a, [stopId]: at }));
    } finally {
      setNow(Date.now());
      setArriving(null);
    }
  };

  // The real-time map (ADR-062): shares the car's position while the trip is in course.
  const mapOn = !!trip?.live && trip.live.map !== 'off';
  const [sharingChoice, setSharingChoice] = useState<boolean | null>(null);
  const sharing = sharingChoice ?? trip?.live?.sharing ?? false;
  const inCourse = !!trip?.departedAt && !trip.arrivedAt;
  const position = useTripPosition(tripId, mapOn && inCourse && sharing);
  const setSharing = async (on: boolean) => {
    setError(null);
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/sharing`, {
          method: 'PUT',
          body: { on },
        }),
      );
      setSharingChoice(on);
    } catch (e) {
      setError(noSignal(e) ? t.tripScreen.noSignalSharing : userMessage(e));
    }
  };

  // An independent driver gives back a departure they took, before it leaves (ADR-205).
  const release = async () => {
    setBusy(true);
    setError(null);
    try {
      await withTimeout(
        api.request(`/me/driving/claims/${encodeURIComponent(tripId)}`, { method: 'DELETE' }),
      );
      router.replace('/');
    } catch (e) {
      setError(noSignal(e) ? t.tripScreen.noSignalRelease : userMessage(e));
      setBusy(false);
    }
  };

  // A departure the driver published: cancelling it also tells the passengers who booked (ADR-323).
  const cancelOwn = () =>
    Alert.alert(t.tripScreen.cancelTitle, t.tripScreen.cancelBody, [
      { text: t.tripScreen.back, style: 'cancel' },
      {
        text: t.tripScreen.cancelConfirm,
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          setError(null);
          withTimeout(
            api.request(`/me/driving/departures/${encodeURIComponent(tripId)}`, {
              method: 'DELETE',
            }),
          )
            .then(() => router.replace('/'))
            .catch((e: unknown) => {
              setError(noSignal(e) ? t.tripScreen.noSignalCancel : userMessage(e));
              setBusy(false);
            });
        },
      },
    ]);

  // The public booking link, to send by WhatsApp or anywhere (ADR-323).
  const shareLink = () =>
    void Share.share({ message: shareMessage(trip!, webUrl(bookingPath(trip!), locale), locale) });

  const mark = async (step: 'depart' | 'arrive') => {
    setBusy(true);
    setError(null);
    // The time the driver tapped, kept if it has to be sent later (ADR-051).
    const at = new Date().toISOString();
    try {
      await withTimeout(
        api.request(`/me/driving/${encodeURIComponent(tripId)}/${step}`, { body: { at } }),
      );
      feedback('success');
      await manifest.reload();
    } catch (e) {
      const early =
        step === 'depart' &&
        Date.parse(trip!.departsAt) - DEPART_EARLY_HOURS * 3_600_000 > Date.parse(at);
      if (noSignal(e) && early) {
        setError(t.tripScreen.earlyNoSignal(DEPART_EARLY_HOURS));
      } else if (noSignal(e)) {
        enqueue(api, user.id, {
          id: `${step}-${tripId}`,
          kind: step,
          tripId,
          at,
          label: `${step === 'depart' ? t.tripScreen.queuedDepart : t.tripScreen.queuedArrive} · ${manifest.data?.route.name ?? ''}`,
        });
      } else {
        setError(userMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={manifest.loading || cargo.loading}
          onRefresh={() => void Promise.all([manifest.reload(), cargo.reload()])}
        />
      }
    >
      {manifest.savedAt ? (
        <SavedAt savedAt={manifest.savedAt} />
      ) : manifest.error ? (
        <LoadError onRetry={manifest.reload} loading={manifest.loading}>
          {manifest.error.userMessage}
        </LoadError>
      ) : null}
      {trip ? (
        <>
          <Hero title={trip.route.name} subtitle={tripDay(trip, locale)} />
          <Card>
            <Row>
              <InitialTile name={trip.organization.tradeName ?? trip.organization.legalName} />
              <Body>
                {trip.organization.tradeName ?? trip.organization.legalName} ·{' '}
                {tripDay(trip, locale)}
              </Body>
            </Row>
            <TripTimeline
              departs={localTime(trip.departsAt)}
              arrives={localTime(trip.arrivesAt)}
              from={trip.from.name}
              to={trip.to.name}
              extraDays={daysBetween(trip.departsAt, trip.arrivesAt)}
            />
            <Body muted>{tripLoad(trip, locale)}</Body>
            {tripFill(trip, locale) ? <Banner tone="info">{tripFill(trip, locale)}</Banner> : null}
            {trip.emptySeatsPaid > 0 ? (
              <Banner tone="info">
                {trip.emptySeatsPaid === 1
                  ? t.tripScreen.oneEmptyPaid
                  : t.tripScreen.emptyPaid(trip.emptySeatsPaid)}
              </Banner>
            ) : null}
          </Card>

          <Card>
            <Subheading>{t.tripScreen.status}</Subheading>
            {trip.arrivedAt ? (
              <Badge
                label={t.tripScreen.left(
                  networkClock(trip.departedAt!),
                  networkClock(trip.arrivedAt),
                )}
                tone="success"
              />
            ) : trip.departedAt ? (
              <>
                <Badge label={t.tripScreen.onRoute(networkClock(trip.departedAt))} tone="warning" />
                <Button
                  title={t.tripScreen.markArrival}
                  loading={busy}
                  onPress={() => void mark('arrive')}
                />
              </>
            ) : (
              <>
                <Body muted>{t.tripScreen.departHint}</Body>
                <Button
                  title={t.tripScreen.markDeparture}
                  loading={busy}
                  onPress={() => void mark('depart')}
                />
              </>
            )}
            {!trip.departedAt ? (
              <Button variant="secondary" title={t.tripScreen.shareWhatsapp} onPress={shareLink} />
            ) : null}
            {trip.ownDeparture && !trip.departedAt ? (
              <Button
                variant="secondary"
                title={t.tripScreen.cancelOwn}
                loading={busy}
                onPress={cancelOwn}
              />
            ) : trip.organization.operatedByPlatform && !trip.departedAt ? (
              <Button
                variant="secondary"
                title={t.tripScreen.release}
                loading={busy}
                onPress={() => void release()}
              />
            ) : null}
            {trip.pendingStep ? <Banner tone="warning">{t.tripScreen.pending}</Banner> : null}
            {error ? <Banner tone="error">{error}</Banner> : null}
          </Card>

          {mapOn && inCourse ? (
            <Card>
              <Subheading>{t.tripScreen.liveMap}</Subheading>
              <Body muted>
                {sharing
                  ? position === 'denied'
                    ? t.tripScreen.locationDenied
                    : position === 'unavailable'
                      ? t.tripScreen.locationUnavailable
                      : t.tripScreen.sharingNow
                  : t.tripScreen.notSharing}
              </Body>
              <Button
                variant={sharing ? 'secondary' : 'primary'}
                title={sharing ? t.tripScreen.pause : t.tripScreen.shareLocation}
                onPress={() => void setSharing(!sharing)}
              />
            </Card>
          ) : null}

          {trip.departedAt ? (
            <TripClosingCard organizationId={trip.organization.id} tripId={trip.id} />
          ) : null}

          <Card>
            <Subheading>{t.tripScreen.parcels(cargo.data?.length ?? 0)}</Subheading>
            {cargo.error ? (
              <LoadError onRetry={cargo.reload} loading={cargo.loading}>
                {cargo.error.userMessage}
              </LoadError>
            ) : null}
            {cargo.data && cargo.data.length > 0 ? (
              cargo.data.map((parcel) => (
                <Card key={parcel.id}>
                  <Row>
                    <Body>
                      #{parcel.code} · {t.parcelSize[parcel.size]}
                    </Body>
                    <Badge
                      label={t.parcelStatus[parcel.status]}
                      tone={
                        parcel.status === 'arrived' || parcel.status === 'delivered'
                          ? 'success'
                          : 'warning'
                      }
                    />
                  </Row>
                  <Body>{parcel.description}</Body>
                  <Body muted>
                    {parcel.from.city} · {parcel.from.name} → {parcel.to.city} · {parcel.to.name}
                  </Body>
                </Card>
              ))
            ) : (
              <Body muted>
                {cargo.loading ? t.tripScreen.loadingManifest : t.tripScreen.noParcels}
              </Body>
            )}
          </Card>

          <PinCheck
            organizationId={trip.organization.id}
            tripId={trip.id}
            onBoarded={() => void manifest.reload()}
          />

          <Subheading>{t.tripScreen.pickups(trip.passengers.length)}</Subheading>
          {trip.passengers.length === 0 ? (
            <Body muted>{t.tripScreen.nobody}</Body>
          ) : (
            pickupList(trip).map((pickup) => (
              <PickupStopCard
                key={pickup.stop.id}
                pickup={pickup}
                arrivedAt={arrivals[pickup.stop.id] ?? null}
                now={now}
                canArrive={!trip.arrivedAt}
                busy={arriving === pickup.stop.id}
                notice={notices[pickup.stop.id] ?? null}
                onArrive={() => void arrive(pickup.stop.id)}
              />
            ))
          )}
        </>
      ) : null}
    </Screen>
  );
}
