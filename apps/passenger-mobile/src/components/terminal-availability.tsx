import { Body, useApi } from '@vtp/mobile-core';
import type { TerminalAvailability } from '@vtp/shared-types';
import { usePolling } from '@/lib/use-polling';
import { Platform } from 'react-native';
import { LiveMap } from '@/components/live-map';
import { useT } from '@/i18n/use-t';

const POLL_MS = 20_000;

/**
 * How many drivers are available near a terminal (ADR-063). Nothing when no line shows it. The
 * map has only rounded, merged points and none at night or with few drivers.
 */
export function TerminalAvailabilityNote({
  stopId,
  stop = false,
}: {
  stopId: string;
  /** An ordinary stop of a corridor (taxi or moto by stretch) instead of a terminal. */
  stop?: boolean;
}) {
  const { t } = useT();
  const availability = useApi<TerminalAvailability>(
    `/taxi/terminals/${encodeURIComponent(stopId)}/availability`,
    { auth: false },
  );
  const { reload } = availability;
  usePolling(reload, POLL_MS);
  const data = availability.data;
  // No line shows its availability here (or nobody is available): keep the screen quiet.
  if (!data || data.count === 0) return null;
  return (
    <>
      <Body>{(stop ? t.liveMap.availableNearStop : t.liveMap.availableNear)(data.count)}</Body>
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
