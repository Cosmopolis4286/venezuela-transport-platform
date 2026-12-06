import { Body, useApi } from '@vtp/mobile-core';
import type { TerminalAvailability } from '@vtp/shared-types';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { LiveMap } from '@/components/live-map';
import { useT } from '@/i18n/use-t';

const POLL_MS = 20_000;

/**
 * How many drivers are available near a terminal (ADR-063). Nothing when no line shows it. The
 * map has only rounded, merged points and none at night or with few drivers.
 */
export function TerminalAvailabilityNote({ stopId }: { stopId: string }) {
  const { t } = useT();
  const availability = useApi<TerminalAvailability>(
    `/taxi/terminals/${encodeURIComponent(stopId)}/availability`,
    { auth: false },
  );
  const { reload } = availability;
  useEffect(() => {
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const data = availability.data;
  // No line shows its availability here (or nobody is available): keep the screen quiet.
  if (!data || data.count === 0) return null;
  return (
    <>
      <Body>{t.liveMap.availableNear(data.count)}</Body>
      {data.hidden ? <Body muted>{t.liveMap.availableHidden}</Body> : null}
      {Platform.OS !== 'web' && data.points.length > 0 ? (
        <LiveMap
          label={t.liveMap.availableMap}
          markers={data.points.map((p, i) => ({
            id: `${i}`,
            latitude: p.latitude,
            longitude: p.longitude,
            title: t.liveMap.availableMap,
          }))}
        />
      ) : null}
    </>
  );
}
