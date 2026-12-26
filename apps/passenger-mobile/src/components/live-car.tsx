import { Body, Card, LiveMap, Subheading, useApi, usePolling } from '@vtp/mobile-core';
import type { Booking, BookingLive } from '@vtp/shared-types';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useT } from '@/i18n/use-t';
import { useRouteLine } from '@/lib/use-route-line';

const POLL_MS = 10_000;
const STREAM_POLL_MS = 60_000;
/** The map is looked up from this long before the departure until this long after the arrival. */
const WINDOW_MS = 30 * 60_000;

/**
 * Where the car of a paid booking is, while it is on the way (ADR-062). Shows nothing when the
 * line has no map; before the driver shares, a short note.
 */
export function LiveCar({
  booking,
  liveTick = 0,
  streaming = false,
}: {
  booking: Booking;
  /** Goes up when the booking's stream says something changed: the car is asked for again. */
  liveTick?: number;
  /** The stream is open: polling is only a safety net. */
  streaming?: boolean;
}) {
  const { t, locale } = useT();
  const [now, setNow] = useState(() => Date.now());
  const inWindow =
    now >= Date.parse(booking.trip.departsAt) - WINDOW_MS &&
    now <= Date.parse(booking.trip.arrivesAt) + WINDOW_MS;
  const line = useRouteLine(inWindow ? booking.route.id : null);
  const live = useApi<BookingLive>(inWindow ? `/me/bookings/${booking.id}/live` : null);
  const { reload } = live;
  const shouldPoll =
    inWindow && live.data?.status !== 'arrived' && live.data?.status !== 'unavailable';
  usePolling(
    () => {
      setNow(Date.now());
      void reload();
    },
    streaming ? STREAM_POLL_MS : POLL_MS,
    shouldPoll,
  );
  // The stream says the car moved (or the trip changed): ask for it now.
  useEffect(() => {
    if (liveTick > 0 && shouldPoll) void reload();
  }, [liveTick]); // eslint-disable-line react-hooks/exhaustive-deps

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
              centerLabel={t.liveMap.center}
              line={line}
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
