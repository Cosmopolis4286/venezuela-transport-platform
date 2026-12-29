import {
  Badge,
  Banner,
  Button,
  Field,
  PageTitle,
  Screen,
  Subheading,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { localTime, longDate, type Booking } from '@vtp/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';
import { lookupLink } from '@/components/share-tickets';
import { TicketQr } from '@/components/ticket-qr';
import { TicketCard } from '@/components/ticket-card';
import { TicketPin } from '@/components/ticket-pin';
import { useT } from '@/i18n/use-t';
import { BOOKING_TONE } from '@/lib/booking-labels';
import { safeRouteId } from '@/lib/route-id';

/** Look up a booking with its code and a passenger's ID number, without signing in (ADR-169). */
export default function LookupBookingScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { api } = useAuth();
  const { t, shared, locale } = useT();
  const [code, setCode] = useState(safeRouteId(params.code) ?? '');
  const [documentNumber, setDocumentNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);

  const search = async () => {
    if (!code.trim() || !documentNumber.trim()) {
      setError(t.lookup.invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setBooking(
        await api.request<Booking>('/bookings/lookup', {
          method: 'POST',
          auth: false,
          body: { code: code.trim(), documentNumber: documentNumber.trim() },
        }),
      );
    } catch (e) {
      const status = (e as { status?: number }).status;
      setError(status === 404 || status === 400 ? t.lookup.notFound : userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setBooking(null);
    setDocumentNumber('');
  };

  if (!booking) {
    return (
      <Screen>
        <PageTitle title={t.nav.lookup} subtitle={t.lookup.intro} />
        <Field
          label={t.lookup.code}
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Field
          label={t.lookup.document}
          value={documentNumber}
          onChangeText={setDocumentNumber}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button size="large" title={t.lookup.search} loading={busy} onPress={() => void search()} />
      </Screen>
    );
  }

  const confirmed = booking.status === 'confirmed';
  return (
    <Screen>
      <PageTitle
        title={booking.route.name}
        subtitle={`${longDate(booking.trip.departsAt, locale)} ${localTime(booking.trip.departsAt)} · ${booking.code}`}
      />
      <Badge
        label={`${t.lookup.status}: ${shared.bookingStatus[booking.status]}`}
        tone={BOOKING_TONE[booking.status]}
      />
      {!confirmed ? <Banner tone="info">{t.lookup.notConfirmed}</Banner> : null}
      <Subheading>{t.lookup.tickets}</Subheading>
      {booking.passengers.map((p) =>
        p.ticket ? (
          <TicketCard
            key={p.seatNumber}
            seat={t.seat(p.seatNumber)}
            name={`${p.firstName} ${p.lastName}`}
            document={`${p.documentType}-${p.documentNumber}`}
          >
            <TicketQr
              value={p.ticket.qr}
              pin={p.ticket.pin}
              name={`${p.firstName} ${p.lastName}`}
            />
            {p.ticket.pin ? <TicketPin pin={p.ticket.pin} /> : null}
          </TicketCard>
        ) : null,
      )}
      {confirmed ? (
        <Button
          size="large"
          title={t.booking.shareTickets}
          onPress={() =>
            void Share.share({
              message: t.booking.shareTicketsMessage(
                booking.route.name,
                `${longDate(booking.trip.departsAt, locale)} ${localTime(booking.trip.departsAt)}`,
                booking.code,
                lookupLink(booking.code, locale),
              ),
            }).catch(() => undefined)
          }
        />
      ) : null}
      <Button variant="secondary" title={t.lookup.another} onPress={reset} />
    </Screen>
  );
}
