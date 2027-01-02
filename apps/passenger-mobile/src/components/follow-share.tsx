import { Banner, Body, Button, Card, useAuth, userMessage, webUrl } from '@vtp/mobile-core';
import { localTime, longDate, type Booking, type BookingFollowLink } from '@vtp/shared-types';
import { useState } from 'react';
import { Alert, Share } from 'react-native';
import { useT } from '@/i18n/use-t';

/** The public page a relative opens to follow the trip (the token is the secret). */
export function followLink(token: string, locale: Parameters<typeof webUrl>[1]): string {
  return webUrl(`/seguir/${encodeURIComponent(token)}`, locale);
}

/**
 * "Compartir mi viaje en vivo": a private link a relative opens without an account to see where
 * the car is, the plate and the driver. The passenger can turn it off; it dies when the trip arrives.
 */
export function FollowShare({ booking }: { booking: Booking }) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const share = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { token } = await api.request<BookingFollowLink>(
        `/me/bookings/${booking.id}/follow-link`,
        { method: 'POST' },
      );
      await Share.share({
        message: t.booking.followMessage(
          booking.route.name,
          `${longDate(booking.trip.departsAt, locale)} ${localTime(booking.trip.departsAt)}`,
          followLink(token, locale),
        ),
      }).catch(() => undefined);
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await api.request(`/me/bookings/${booking.id}/follow-link`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: t.booking.followOffDone });
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Button title={t.booking.followShare} loading={busy} onPress={() => void share()} />
      <Body muted>{t.booking.followHint}</Body>
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Button
        variant="link"
        title={t.booking.followOff}
        disabled={busy}
        onPress={() =>
          Alert.alert(t.booking.followOffTitle, t.booking.followOffAsk, [
            { text: t.booking.followKeep, style: 'cancel' },
            { text: t.booking.followOff, style: 'destructive', onPress: () => void turnOff() },
          ])
        }
      />
    </Card>
  );
}
