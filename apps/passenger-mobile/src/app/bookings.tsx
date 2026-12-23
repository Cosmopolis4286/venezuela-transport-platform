import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Row,
  Hero,
  Screen,
  useApi,
  useColors,
  useCurrentUser,
  EmptyState,
  SkeletonList,
} from '@vtp/mobile-core';
import { localTime, longDate, todayInVenezuela, type Booking } from '@vtp/shared-types';
import { router } from 'expo-router';
import { Fragment, useEffect } from 'react';
import { Pressable, RefreshControl, Text } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { BOOKING_TONE } from '@/lib/booking-labels';
import { useOlder } from '@/lib/use-older';
import { saveBookings, useSavedTickets } from '@/lib/saved-tickets-store';
import { useSearch } from '@/lib/search-context';
import { formatClock, useSecondsLeft } from '@/lib/use-countdown';
import { useSellingZones } from '@/lib/zones';

/** The seconds left to pay a held booking, visible in the list without opening it. */
function HoldLeft({ expiresAt }: { expiresAt: string | null }) {
  const { t } = useT();
  const left = useSecondsLeft(expiresAt);
  if (!expiresAt || left === 0) return null;
  return <Banner tone="warning">{t.bookings.holdLeft(formatClock(left))}</Banner>;
}

/** Read outside the render so the screen stays pure (react-hooks/purity). */
const currentTime = () => Date.now();

export default function MyBookings() {
  const colors = useColors();
  const { t, shared, locale } = useT();
  const user = useCurrentUser();
  const search = useSearch();
  const bookings = useApi<Booking[]>('/me/bookings');
  const saved = useSavedTickets();
  // Each list loaded with signal refreshes the tickets kept on the phone.
  useEffect(() => {
    if (bookings.data) saveBookings(user.id, bookings.data);
  }, [bookings.data, user.id]);
  const history = useOlder<Booking>('/me/bookings', bookings.data, 50, (b) => b.createdAt);
  // The same trip again: the stops go to the search and the date is today.
  const repeat = (booking: Booking) => {
    search.setStop('from', booking.from);
    search.setStop('to', booking.to);
    search.setDate(todayInVenezuela());
    router.push('/results');
  };
  // Trip packs live next to the trips, not in a tab of their own; only where a zone sells.
  const zones = useSellingZones();
  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={bookings.loading}
          onRefresh={() => {
            history.reset();
            void bookings.reload();
          }}
        />
      }
    >
      <Hero title={t.nav.bookings} />
      {zones.length ? (
        <Button
          variant="secondary"
          title={t.packs.mine}
          onPress={() => router.push('/trip-packs')}
        />
      ) : null}
      {bookings.error ? (
        <LoadError loading={bookings.loading} onRetry={bookings.reload}>
          {bookings.error.userMessage}
        </LoadError>
      ) : null}
      {bookings.error && saved.bookings.length ? (
        <>
          <Body muted>{t.saved.noSignal}</Body>
          <Button
            title={t.saved.button(saved.bookings.length)}
            onPress={() => router.push('/saved-tickets')}
          />
        </>
      ) : null}
      {bookings.loading && !bookings.data ? <SkeletonList /> : null}
      {bookings.data?.length === 0 ? (
        <EmptyState
          icon="ticket-outline"
          title={t.bookings.none}
          actionTitle={t.bookings.searchTrip}
          onAction={() => router.push('/')}
        />
      ) : null}
      {history.items.map((booking) => {
        const tripState = booking.trip.cancellation
          ? { label: t.bookings.tripCancelled, tone: 'danger' as const }
          : booking.trip.destinationArrivedAt
            ? { label: t.bookings.tripCompleted, tone: 'success' as const }
            : booking.trip.departedAt
              ? { label: t.bookings.tripInProgress, tone: 'warning' as const }
              : booking.status === 'confirmed' &&
                  Date.parse(booking.trip.departsAt) <= currentTime()
                ? { label: t.bookings.departureUnconfirmed, tone: 'warning' as const }
                : {
                    label: shared.bookingStatus[booking.status],
                    tone: BOOKING_TONE[booking.status],
                  };
        return (
          <Fragment key={booking.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.bookings.a11y(booking.code)}
              onPress={() => router.push({ pathname: '/booking/[id]', params: { id: booking.id } })}
            >
              <Card>
                <Row>
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                    {booking.from.city} → {booking.to.city}
                  </Text>
                  <Badge label={tripState.label} tone={tripState.tone} />
                </Row>
                <Body muted>
                  {longDate(booking.trip.departsAt, locale)} · {localTime(booking.trip.departsAt)} ·{' '}
                  {t.seats(booking.passengers.length)} · {booking.code}
                </Body>
              </Card>
            </Pressable>
            {booking.status === 'held' ? <HoldLeft expiresAt={booking.expiresAt} /> : null}
            {booking.status !== 'held' ? (
              <Button
                variant="link"
                title={t.bookings.repeat(booking.from.city, booking.to.city)}
                onPress={() => repeat(booking)}
              />
            ) : null}
          </Fragment>
        );
      })}
      {history.error ? <Banner tone="error">{history.error}</Banner> : null}
      {history.canLoadMore ? (
        <Button
          variant="secondary"
          title={t.bookings.older}
          loading={history.loading}
          onPress={() => void history.loadMore()}
        />
      ) : null}
    </Screen>
  );
}
