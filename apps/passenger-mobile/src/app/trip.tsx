import {
  ApiError,
  Banner,
  Body,
  Button,
  Heading,
  Hero,
  LegalLinks,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useColors,
  userMessage,
} from '@vtp/mobile-core';
import {
  daysBetween,
  localTime,
  longDate,
  MAX_SEATS_PER_BOOKING,
  seatGrid,
  suggestSeats,
  SEAT_PICK_MINUTES,
  type SeatPickResult,
  type TripAvailability,
} from '@vtp/shared-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { PaymentMethodsNotice } from '@/components/payment-methods-notice';
import { PriceBreakdown } from '@/components/price-breakdown';
import { SeatMap } from '@/components/seat-map';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { useBookingDraft } from '@/lib/booking-draft';
import { reconcileSeats, seatsUnavailable } from '@/lib/booking-seats';
import { usePolling } from '@/lib/use-polling';
import { useSearch } from '@/lib/search-context';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** No seats chosen (a stable value, so effects that depend on it do not re-run). */
const NO_SEATS: string[] = [];

/** How often the seat map is refreshed while the passenger looks at it. */
const SEATS_POLL_MS = 20_000;

/** Seat selection for one departure. Public; holding the seats needs an account. */
export default function TripScreen() {
  const { scheduleId, serviceDate } = useLocalSearchParams<{
    scheduleId: string;
    serviceDate: string;
  }>();
  const { from, to } = useSearch();
  const { state, continueAsGuest, api } = useAuth();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const draft = useBookingDraft();
  const colors = useColors();
  const { t, shared, locale } = useT();
  const [selected, setSelected] = useState<string[]>([]);
  const [count, setCount] = useState('1');
  const [party, setParty] = useState('2');
  const [suggestion, setSuggestion] = useState<'together' | 'apart' | null>(null);
  const query =
    from && to && scheduleId && serviceDate
      ? `/trips/availability?${new URLSearchParams({ scheduleId, serviceDate, from: from.id, to: to.id })}`
      : null;
  const trip = useApi<TripAvailability>(query, { auth: false });
  // Coming back (e.g. after losing a seat to someone else): fresh availability, and the seats of
  // the same departure still chosen; the ones taken meanwhile are dropped and reported below.
  const { reload } = trip;
  const sameDeparture =
    draft.trip?.scheduleId === scheduleId && draft.trip?.serviceDate === serviceDate;
  const draftSeats = useRef<string[]>([]);
  const seatsToKeep = sameDeparture ? draft.seats : NO_SEATS;
  useEffect(() => {
    draftSeats.current = seatsToKeep;
  }, [seatsToKeep]);
  useRefreshOnFocus(
    useCallback(async () => {
      setSelected(draftSeats.current);
      await reload();
    }, [reload]),
    0,
  );
  // The map is not static: others buy while this screen is open (every 20 s, in front only).
  usePolling(reload, SEATS_POLL_MS, Boolean(query));
  // Seats someone else took while this screen was open or the passenger was typing names: they
  // are dropped from the choice and reported (until the next tap on the map).
  const { kept: chosen, lost } = reconcileSeats(selected, trip.data?.takenSeats ?? []);
  // Seats are kept for this phone a few minutes while the passenger types (ADR-175): the choice
  // is sent after a short pause, and sent again before the time runs out.
  const [pickNote, setPickNote] = useState<string | null>(null);
  const [renew, setRenew] = useState(0);
  const [heldUntil, setHeldUntil] = useState<number | null>(null);
  const confirmed = useRef<string[]>([]);
  const pickable = Boolean(
    trip.data?.bookable && trip.data.headwayMinutes === null && !trip.data.serviceNotice,
  );
  const chosenKey = chosen.join(',');
  const { reload: reloadSeats } = trip;
  useEffect(() => {
    if (!query || !pickable || (!chosen.length && !confirmed.current.length)) return;
    const wait = setTimeout(() => {
      api
        .request<SeatPickResult>('/trips/seat-picks', {
          method: 'PUT',
          auth: false,
          body: {
            scheduleId,
            serviceDate,
            fromStopId: from?.id,
            toStopId: to?.id,
            holder: draft.pickToken,
            seats: chosen,
          },
        })
        .then((result) => {
          confirmed.current = chosen;
          setHeldUntil(result.expiresAt ? Date.parse(result.expiresAt) : null);
        })
        .catch((e: unknown) => {
          if (!(e instanceof ApiError) || e.reason !== 'SEAT_TAKEN') return;
          // Someone picked one of them first: keep what was already ours and show their seat taken.
          const gone = chosen.filter((seat) => !confirmed.current.includes(seat));
          setPickNote(t.trip.seatsTaken(gone.join(', ')));
          setSelected(confirmed.current);
          void reloadSeats();
        });
    }, 400);
    return () => clearTimeout(wait);
    // Only the choice and the renewal matter; the rest of the trip does not change here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenKey, renew, pickable]);
  useEffect(() => {
    if (heldUntil === null) return;
    const timer = setTimeout(
      () => {
        setHeldUntil(null);
        setRenew((n) => n + 1);
      },
      Math.max(heldUntil - Date.now(), 1_000),
    );
    return () => clearTimeout(timer);
  }, [heldUntil]);
  if (!query) return <Redirect href="/" />;
  if (!trip.data) {
    return (
      <Screen>
        {trip.error ? (
          <LoadError loading={trip.loading} onRetry={trip.reload}>
            {trip.error.userMessage}
          </LoadError>
        ) : (
          <ActivityIndicator color={colors.text} />
        )}
      </Screen>
    );
  }

  const data = trip.data;
  const free = data.capacity - data.takenSeats.length;
  const toggle = (seat: string) => {
    setPickNote(null);
    setSelected(
      chosen.includes(seat)
        ? chosen.filter((s) => s !== seat)
        : chosen.length >= MAX_SEATS_PER_BOOKING
          ? chosen
          : [...chosen, seat],
    );
  };
  const extraDays = daysBetween(data.departsAt, data.arrivesAt);

  const open = data.headwayMinutes !== null && data.lastDepartsAt !== null;
  const counts = Array.from(
    { length: Math.min(MAX_SEATS_PER_BOOKING, Math.max(free, 0)) },
    (_, i) => String(i + 1),
  );
  /**
   * Not signed in: buy without an account (a guest kept on this phone, ADR-034) and go on with
   * `next`; or sign in. Continuing accepts the Terms and Privacy Policy, as the line says.
   */
  const startWithout = (next: () => void) => (
    <>
      <Button
        title={t.trip.continueNoAccount}
        loading={joining}
        onPress={() => {
          setJoining(true);
          setJoinError(null);
          continueAsGuest()
            .then(next)
            .catch((e: unknown) => setJoinError(userMessage(e)))
            .finally(() => setJoining(false));
        }}
      />
      <LegalLinks prefix="continue" />
      {joinError ? <Banner tone="error">{joinError}</Banner> : null}
      <Button
        title={t.trip.haveAccount}
        variant="secondary"
        onPress={() => router.push('/sign-in')}
      />
    </>
  );

  if (open) {
    const passengers = Math.min(Number(count), counts.length);
    return (
      <Screen>
        <Heading>{data.route.name}</Heading>
        <Body muted>
          {data.operator.tradeName ?? data.operator.legalName} · {longDate(data.departsAt, locale)}
        </Body>
        <Body muted>
          {data.from.name} → {data.to.name}
        </Body>
        {data.delayMinutes ? (
          <Banner tone="warning">{t.trip.delayedBy(data.delayMinutes)}</Banner>
        ) : null}
        {data.serviceNotice ? (
          <Banner tone="warning">{t.trip.noService(data.serviceNotice.reason)}</Banner>
        ) : !data.bookable ? (
          <Banner tone="info">{data.fare ? t.trip.departed : t.trip.counterOnly}</Banner>
        ) : (
          <>
            <Banner tone="info">
              {t.trip.openTicket(localTime(data.departsAt), localTime(data.lastDepartsAt!))}
            </Banner>
            <PaymentMethodsNotice trip={data} />
            {counts.length ? (
              <Segmented
                label={t.trip.howMany}
                options={counts.map((value) => ({ value, label: value }))}
                value={String(passengers)}
                onChange={setCount}
              />
            ) : null}
            {passengers > 0 ? (
              <PriceBreakdown
                label={t.passengerCount(passengers)}
                fares={(Number(data.fare!.amount) * passengers).toFixed(2)}
                rate={data.serviceFeeRate}
                currency={data.fare!.currency}
              />
            ) : null}
            {state.status === 'signedIn' ? (
              <Button
                title={t.trip.continue}
                disabled={passengers < 1}
                onPress={() => {
                  // Open tickets carry no seat: the API numbers them.
                  draft.start(
                    data,
                    Array.from({ length: passengers }, () => ''),
                  );
                  router.push('/passengers');
                }}
              />
            ) : passengers > 0 ? (
              startWithout(() => {
                draft.start(
                  data,
                  Array.from({ length: passengers }, () => ''),
                );
                router.push('/passengers');
              })
            ) : null}
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Hero
        title={`${localTime(data.departsAt)} → ${localTime(data.arrivesAt)}${extraDays ? t.dayOffset(extraDays) : ''}`}
        subtitle={`${data.operator.tradeName ?? data.operator.legalName} · ${shared.serviceClass[data.serviceClass]} · ${longDate(data.departsAt, locale)}`}
      />
      <Body muted>
        {data.from.name} → {data.to.name}
      </Body>
      {data.amenities.length ? (
        <Body muted>{data.amenities.map((a) => shared.vehicleAmenity[a]).join(' · ')}</Body>
      ) : null}
      {data.serviceNotice ? (
        <Banner tone="warning">{t.trip.noService(data.serviceNotice.reason)}</Banner>
      ) : !data.bookable ? (
        <Banner tone="info">{data.fare ? t.trip.departed : t.trip.counterOnly}</Banner>
      ) : (
        <>
          <PaymentMethodsNotice trip={data} />
          <Subheading>{t.trip.chooseSeats}</Subheading>
          <Body muted>{t.trip.seatsHelp(free, MAX_SEATS_PER_BOOKING)}</Body>
          {lost.length ? (
            <Banner tone="warning">{t.trip.seatsTaken(lost.join(', '))}</Banner>
          ) : pickNote ? (
            <Banner tone="warning">{pickNote}</Banner>
          ) : null}
          {free > 1 ? (
            <>
              <Segmented
                label={t.trip.whoTravels}
                options={Array.from({ length: Math.min(MAX_SEATS_PER_BOOKING, free) - 1 }, (_, i) =>
                  String(i + 2),
                ).map((value) => ({ value, label: value }))}
                value={party}
                onChange={setParty}
              />
              <Button
                variant="secondary"
                title={t.trip.suggestTogether}
                onPress={() => {
                  const found = suggestSeats(
                    seatGrid(data),
                    seatsUnavailable(data.takenSeats, data.pickedSeats, []),
                    Math.min(Number(party), free),
                  );
                  setSelected(found.seats);
                  setSuggestion(found.together ? 'together' : 'apart');
                }}
              />
              {suggestion && chosen.length > 1 ? (
                <Banner tone="info">
                  {suggestion === 'together' ? t.trip.suggestedTogether : t.trip.suggestedApart}
                </Banner>
              ) : null}
            </>
          ) : null}
          <SeatMap
            trip={{
              ...data,
              takenSeats: seatsUnavailable(data.takenSeats, data.pickedSeats, chosen),
            }}
            selected={chosen}
            onToggle={toggle}
          />
          {chosen.length ? <Body muted>{t.trip.seatsHeld(SEAT_PICK_MINUTES)}</Body> : null}
          {chosen.length ? (
            <PriceBreakdown
              label={t.seats(chosen.length)}
              fares={(Number(data.fare!.amount) * chosen.length).toFixed(2)}
              rate={data.serviceFeeRate}
              currency={data.fare!.currency}
            />
          ) : null}
          {state.status === 'signedIn' ? (
            <Button
              title={t.trip.continue}
              disabled={!chosen.length}
              onPress={() => {
                draft.start(data, chosen);
                router.push('/passengers');
              }}
            />
          ) : chosen.length ? (
            startWithout(() => {
              draft.start(data, chosen);
              router.push('/passengers');
            })
          ) : (
            <Body muted>{t.trip.chooseSeats}</Body>
          )}
        </>
      )}
    </Screen>
  );
}
