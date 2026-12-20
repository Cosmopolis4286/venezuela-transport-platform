import {
  Banner,
  Button,
  Card,
  Field,
  Subheading,
  useAuth,
  userMessage,
  webUrl,
} from '@vtp/mobile-core';
import { localTime, longDate, type Booking } from '@vtp/shared-types';
import { useState } from 'react';
import { Share } from 'react-native';
import { useT } from '@/i18n/use-t';

/** Link to the public "look up a booking" page of the website, with the code filled in (ADR-169). */
export function lookupLink(code: string, locale: Parameters<typeof webUrl>[1]): string {
  return webUrl(`/buscar-reserva?codigo=${encodeURIComponent(code)}`, locale);
}

/**
 * Paid booking: share it (WhatsApp or any app) or e-mail the link to the tickets. Whoever
 * receives the link still needs the code and a passenger's ID number to open it.
 */
export function ShareTickets({ booking }: { booking: Booking }) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const share = () =>
    void Share.share({
      message: t.booking.shareTicketsMessage(
        booking.route.name,
        `${longDate(booking.trip.departsAt, locale)} ${localTime(booking.trip.departsAt)}`,
        booking.code,
        lookupLink(booking.code, locale),
      ),
    }).catch(() => undefined);

  const send = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.request(`/me/bookings/${booking.id}/email`, {
        method: 'POST',
        body: { email: email.trim(), locale },
      });
      setMessage({ tone: 'success', text: t.booking.emailSent(email.trim()) });
      setEmail('');
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Button title={t.booking.shareTickets} onPress={share} />
      <Subheading>{t.booking.emailTitle}</Subheading>
      <Field
        label={t.booking.emailLabel}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Button
        variant="secondary"
        title={t.booking.emailSend}
        loading={busy}
        disabled={!email.includes('@')}
        onPress={() => void send()}
      />
    </Card>
  );
}
