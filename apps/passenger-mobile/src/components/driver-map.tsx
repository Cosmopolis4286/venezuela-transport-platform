import type { DriverApproach } from '@vtp/shared-types';
import { useMemo } from 'react';
import { LiveMap, type LiveMarker } from '@/components/live-map';

/**
 * Live map of the ride (ADR-047): the driver's last location and, while they come, the pickup
 * point. The ride screen reloads often, so the driver glides toward the pickup.
 */
export function DriverMap({
  approach,
  driverLabel,
  pickupLabel,
}: {
  approach: DriverApproach;
  driverLabel: string;
  pickupLabel: string;
}) {
  const { latitude, longitude, pickup } = approach;
  const markers = useMemo<LiveMarker[]>(
    () => [
      { id: 'driver', latitude, longitude, title: driverLabel },
      ...(pickup
        ? [
            {
              id: 'pickup',
              latitude: pickup.latitude,
              longitude: pickup.longitude,
              title: pickupLabel,
              pin: '#16a34a',
            },
          ]
        : []),
    ],
    [latitude, longitude, pickup, driverLabel, pickupLabel],
  );
  return <LiveMap markers={markers} label={driverLabel} height={220} />;
}
