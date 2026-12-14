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
} from '@vtp/mobile-core';
import { localTime, longDate, type Booking } from '@vtp/shared-types';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { BOOKING_TONE } from '@/lib/booking-labels';
import { useOlder } from '@/lib/use-older';
import { saveBookings, useSavedTickets } from '@/lib/saved-tickets-store';
import { useSellingZones } from '@/lib/zones';

export default function MyBookings() {
  const colors = useColors();
  const { t, shared, locale } = useT();
  const user = useCurrentUser();
  const bookings = useApi<Booking[]>('/me/bookings');
  const saved = useSavedTickets();
  // Each list loaded with signal refreshes the tickets kept on the phone.
  useEffect(() => {
    if (bookings.data) saveBookings(user.id, bookings.data);
  }, [bookings.data, user.id]);
  const history = useOlder<Booking>('/me/bookings', bookings.data, 50, (b) => b.createdAt);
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
      {bookings.loading && !bookings.data ? <ActivityIndicator color={colors.text} /> : null}
      {bookings.data?.length === 0 ? (
        <>
          <Body muted>{t.bookings.none}</Body>
          <Button title={t.bookings.searchTrip} onPress={() => router.push('/')} />
        </>
      ) : null}
      {history.items.map((booking) => (
        <Pressable
          key={booking.id}
          accessibilityRole="button"
          accessibilityLabel={t.bookings.a11y(booking.code)}
          onPress={() => router.push({ pathname: '/booking/[id]', params: { id: booking.id } })}
        >
          <Card>
            <Row>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                {booking.from.city} → {booking.to.city}
              </Text>
              <Badge
                label={shared.bookingStatus[booking.status]}
                tone={BOOKING_TONE[booking.status]}
              />
            </Row>
            <Body muted>
              {longDate(booking.trip.departsAt, locale)} · {localTime(booking.trip.departsAt)} ·{' '}
              {t.seats(booking.passengers.length)} · {booking.code}
            </Body>
          </Card>
        </Pressable>
      ))}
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
