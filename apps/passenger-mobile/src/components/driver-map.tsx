import type { DriverApproach } from '@vtp/shared-types';
import { useMemo } from 'react';
import { LiveMap, type LiveMarker } from '@vtp/mobile-core';

/**
 * Live map of the ride (ADR-047): the driver's last location and, while they come, the pickup
 * point. The ride screen reloads often, so the driver glides toward the pickup.
 */
export function DriverMap({
  approach,
  driverLabel,
  pickupLabel,
  centerLabel,
}: {
  approach: DriverApproach;
  driverLabel: string;
  pickupLabel: string;
  centerLabel: string;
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
  return <LiveMap markers={markers} label={driverLabel} centerLabel={centerLabel} height={220} />;
}
