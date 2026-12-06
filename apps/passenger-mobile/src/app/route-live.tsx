import { Banner, Body, Card, Heading, Screen, Subheading, useApi } from '@vtp/mobile-core';
import { localTime, type RouteLive } from '@vtp/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { LiveMap } from '@/components/live-map';
import { useT } from '@/i18n/use-t';

const POLL_MS = 10_000;

/** The cars of a route on the way, with their free seats (ADR-062). Public: no account needed. */
export default function RouteLiveScreen() {
  const { routeId } = useLocalSearchParams<{ routeId: string }>();
  const { t } = useT();
  const live = useApi<RouteLive>(`/routes/${encodeURIComponent(routeId)}/live`, { auth: false });
  const { reload } = live;
  useEffect(() => {
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const data = live.data;
  return (
    <Screen>
      {live.error && !data ? <Banner tone="error">{live.error.userMessage}</Banner> : null}
      {data ? (
        <>
          <Heading>{data.routeName}</Heading>
          <Subheading>{t.liveMap.routeTitle}</Subheading>
          {data.visibility === 'off' ? <Body muted>{t.liveMap.off}</Body> : null}
          {data.visibility === 'ticket_holders' ? (
            <Body muted>{t.liveMap.onlyTicketHolders}</Body>
          ) : null}
          {data.visibility === 'public' && data.vehicles.length === 0 ? (
            <Body muted>{t.liveMap.none}</Body>
          ) : null}
          {Platform.OS !== 'web' && data.vehicles.length > 0 ? (
            <LiveMap
              label={t.liveMap.routeTitle}
              markers={data.vehicles.map((v) => ({
                id: v.tripId,
                latitude: v.position.latitude,
                longitude: v.position.longitude,
                title: `${localTime(v.departsAt)} · ${
                  v.seatsAvailable > 0 ? t.liveMap.seatsFree(v.seatsAvailable) : t.liveMap.full
                }`,
              }))}
            />
          ) : null}
          {data.vehicles.map((v) => (
            <Card key={v.tripId}>
              <Body>
                {localTime(v.departsAt)} ·{' '}
                {v.seatsAvailable > 0 ? t.liveMap.seatsFree(v.seatsAvailable) : t.liveMap.full}
              </Body>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
