import { Body, Card, Subheading, useApi } from '@vtp/mobile-core';
import type { Booking, BookingLive } from '@vtp/shared-types';
import { useEffect, useState } from 'react';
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
  const { t } = useT();
  const [now, setNow] = useState(() => Date.now());
  const inWindow =
    now >= Date.parse(booking.trip.departsAt) - WINDOW_MS &&
    now <= Date.parse(booking.trip.arrivesAt) + WINDOW_MS;
  const live = useApi<BookingLive>(inWindow ? `/me/bookings/${booking.id}/live` : null);
  const { reload } = live;
  useEffect(() => {
    if (!inWindow) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      void reload();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [inWindow, reload]);

  if (!inWindow || !live.data || live.data.visibility === 'off') return null;
  const { position } = live.data;
  return (
    <Card>
      <Subheading>{t.liveMap.title}</Subheading>
      {position ? (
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
        <Body muted>{t.liveMap.waiting}</Body>
      )}
    </Card>
  );
}
