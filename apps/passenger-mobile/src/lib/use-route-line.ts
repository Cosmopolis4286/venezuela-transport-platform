import { useApi } from '@vtp/mobile-core';
import type { RouteGeometry } from '@vtp/shared-types';
import { useMemo } from 'react';

/**
 * The road a published route follows (ADR-301), ready for a map `Polyline`; `undefined` while it
 * loads, when the route has no track or when `routeId` is null (nothing is requested). The track
 * rarely changes, so it is cached for offline use like the other catalog data.
 */
export function useRouteLine(routeId: string | null) {
  const geometry = useApi<RouteGeometry>(
    routeId ? `/catalog/routes/${encodeURIComponent(routeId)}/geometry` : null,
    { auth: false, cache: true },
  );
  const points = geometry.data?.points;
  return useMemo(
    () =>
      points && points.length > 1
        ? points.map(([latitude, longitude]) => ({ latitude, longitude }))
        : undefined,
    [points],
  );
}
