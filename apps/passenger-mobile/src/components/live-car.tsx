import { Body, Card, Subheading, useApi } from '@vtp/mobile-core';
import type { Booking, BookingLive } from '@vtp/shared-types';
import { useState } from 'react';
import { usePolling } from '@/lib/use-polling';
import { Platform } from 'react-native';
import { LiveMap } from '@/components/live-map';
import { useT } from '@/i18n/use-t';

const POLL_MS = 10_000;
/** The map is looked up from this long before the departure until this long after the arrival. */
const WINDOW_MS = 30 * 60_000;

/**
 * Where the car of a paid booking is, while it is on the way (ADR-062). Shows nothing when the
 * line has no map; before the driver shares, a short note.
 */
export function LiveCar({ booking }: { booking: Booking }) {
  const { t, locale } = useT();
  const [now, setNow] = useState(() => Date.now());
  const inWindow =
    now >= Date.parse(booking.trip.departsAt) - WINDOW_MS &&
    now <= Date.parse(booking.trip.arrivesAt) + WINDOW_MS;
  const live = useApi<BookingLive>(inWindow ? `/me/bookings/${booking.id}/live` : null);
  const { reload } = live;
  const shouldPoll =
    inWindow && live.data?.status !== 'arrived' && live.data?.status !== 'unavailable';
  usePolling(
    () => {
      setNow(Date.now());
      void reload();
    },
    POLL_MS,
    shouldPoll,
  );

  if (!inWindow || !live.data) return null;
  const { position, status } = live.data;
  const etaText = live.data.eta
    ? t.liveMap.eta(
        new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
          Date.parse(live.data.eta.earliestAt),
        ),
        new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
          Date.parse(live.data.eta.latestAt),
        ),
      )
    : null;
  const statusMessage = {
    unavailable: t.liveMap.off,
    not_started: t.liveMap.notStarted,
    paused: t.liveMap.paused,
    no_signal: t.liveMap.noSignal,
    arrived: t.liveMap.arrived,
    sharing: t.liveMap.waiting,
  }[status];
  return (
    <Card>
      <Subheading>{t.liveMap.title}</Subheading>
      {status === 'sharing' && position ? (
        <>
          {Platform.OS === 'web' ? (
            <Body muted>{t.liveMap.webOnly}</Body>
          ) : (
            <LiveMap
              label={t.liveMap.title}
              markers={[
                {
                  id: booking.id,
                  latitude: position.latitude,
                  longitude: position.longitude,
                  title: t.liveMap.car,
                },
              ]}
            />
          )}
          <Body muted>
            {t.liveMap.updated(
              Math.max(0, Math.round((now - Date.parse(position.updatedAt)) / 1000)),
            )}
          </Body>
        </>
      ) : (
        <Body muted>{statusMessage}</Body>
      )}
      {etaText ? <Body>{etaText}</Body> : null}
    </Card>
  );
}
