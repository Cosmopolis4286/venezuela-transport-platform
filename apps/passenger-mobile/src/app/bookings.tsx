import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  Heading,
  ListGroup,
  ListItem,
  LoadError,
  Row,
  Screen,
  Segmented,
  SkeletonList,
  Text,
  useApi,
  useColors,
  useCurrentUser,
} from '@vtp/mobile-core';
import { formatMoney, localTime, longDate, todayInVenezuela, type Booking } from '@vtp/shared-types';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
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
  // Upcoming first: what the passenger opens this screen for is the next trip.
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const now = currentTime();
  const isPast = (b: Booking) =>
    Boolean(b.trip.cancellation) ||
    Boolean(b.trip.destinationArrivedAt) ||
    b.status === 'cancelled' ||
    b.status === 'expired' ||
    Date.parse(b.trip.departsAt) < now - 6 * 3_600_000;
  const shown = history.items
    .filter((b) => (tab === 'past') === isPast(b))
    .sort((a, b) =>
      tab === 'upcoming'
        ? Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt)
        : Date.parse(b.trip.departsAt) - Date.parse(a.trip.departsAt),
    );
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
      <Heading>{t.nav.bookings}</Heading>
      <Segmented
        options={[
          { value: 'upcoming', label: t.bookings.upcoming },
          { value: 'past', label: t.bookings.past },
        ]}
        value={tab}
        onChange={setTab}
      />
      {zones.length ? (
        <ListGroup>
          <ListItem
            icon="ticket-outline"
            title={t.packs.mine}
            onPress={() => router.push('/trip-packs')}
          />
        </ListGroup>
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
      {bookings.data && bookings.data.length > 0 && shown.length === 0 ? (
        <EmptyState
          icon="ticket-outline"
          title={tab === 'past' ? t.bookings.nonePast : t.bookings.noneUpcoming}
          actionTitle={tab === 'upcoming' ? t.bookings.searchTrip : undefined}
          onAction={tab === 'upcoming' ? () => router.push('/') : undefined}
        />
      ) : null}
      {shown.map((booking, index) => {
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
          <View key={booking.id} style={styles.gap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.bookings.a11y(booking.code)}
              onPress={() => router.push({ pathname: '/booking/[id]', params: { id: booking.id } })}
            >
              {/* The closest upcoming trip gets a stronger visual anchor. */}
              <View
                style={
                  tab === 'upcoming' && index === 0
                    ? [styles.nextTrip, { borderColor: colors.brand }]
                    : undefined
                }
              >
                <Card>
                  {tab === 'upcoming' && index === 0 ? (
                    <Row>
                      <Text style={{ color: colors.brand, fontSize: 12, fontWeight: '800' }}>
                        {t.bookings.upcoming}
                      </Text>
                      <Badge label={tripState.label} tone={tripState.tone} />
                    </Row>
                  ) : (
                    <Row>
                      <Badge label={tripState.label} tone={tripState.tone} />
                      <Text style={{ color: colors.muted, fontSize: 13 }}>
                        {longDate(booking.trip.departsAt, locale)}
                      </Text>
                    </Row>
                  )}
                  <Text style={[styles.route, { color: colors.text }]}>
                    {booking.from.city} → {booking.to.city}
                  </Text>
                  <Text style={{ color: colors.muted }}>
                    {booking.from.name} · {localTime(booking.trip.departsAt)}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>
                    {booking.operator.tradeName ?? booking.operator.legalName}
                  </Text>
                  <View style={[styles.tear, { borderColor: colors.border }]} />
                  <Row>
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      {t.bookings.seatsLabel}: {booking.passengers.length}
                    </Text>
                    <Text style={{ color: colors.text, fontWeight: '700', letterSpacing: 1 }}>
                      {booking.code}
                    </Text>
                  </Row>
                  <Row>
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      {longDate(booking.trip.departsAt, locale)}
                    </Text>
                    <Text style={{ color: colors.text, fontWeight: '800' }}>
                      {formatMoney(booking.total.amount, booking.total.currency, locale)}
                    </Text>
                  </Row>
                </Card>
              </View>
            </Pressable>
            {booking.status === 'held' ? <HoldLeft expiresAt={booking.expiresAt} /> : null}
            {booking.status === 'confirmed' ? (
              <Button
                variant="link"
                title={t.booking.showQr}
                onPress={() =>
                  router.push({ pathname: '/booking/[id]', params: { id: booking.id } })
                }
              />
            ) : null}
            {booking.status !== 'held' ? (
              <Button
                variant="link"
                title={t.bookings.repeat(booking.from.city, booking.to.city)}
                onPress={() => repeat(booking)}
              />
            ) : null}
          </View>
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

const styles = StyleSheet.create({
  gap: { gap: 4 },
  nextTrip: { borderLeftWidth: 4, borderRadius: 16, overflow: 'hidden' },
  route: { fontSize: 20, fontWeight: '800', letterSpacing: -0.2 },
  tear: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: 4 },
});
