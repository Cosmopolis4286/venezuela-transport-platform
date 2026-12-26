import { distanceKm, type Stop } from '@vtp/shared-types';

/** Stops farther than this are not "near": the passenger chooses from the list instead. */
export const NEAR_MAX_KM = 30;

/**
 * The stop closest to `position`, with its distance, or null when none has coordinates or the
 * closest is farther than `maxKm`. Computed on the phone, so the position is never sent anywhere.
 */
export function nearestStop(
  stops: readonly Stop[],
  position: { latitude: number; longitude: number },
  maxKm: number = NEAR_MAX_KM,
): { stop: Stop; km: number } | null {
  let best: { stop: Stop; km: number } | null = null;
  for (const stop of stops) {
    if (stop.latitude === null || stop.longitude === null) continue;
    const km = distanceKm(position, { latitude: stop.latitude, longitude: stop.longitude });
    if (!best || km < best.km) best = { stop, km };
  }
  return best && best.km <= maxKm ? best : null;
}

/** How many stops a list shows before the passenger types to search. */
export const STOP_LIST_PREVIEW = 6;

/** Stops matching `query` (name, city or code), or the first few when nothing was typed. */
export function filterStops(stops: readonly Stop[], query: string): Stop[] {
  const q = query.trim().toLocaleLowerCase('es');
  if (!q) return stops.slice(0, STOP_LIST_PREVIEW);
  return stops.filter((s) => `${s.name} ${s.city}`.toLocaleLowerCase('es').includes(q));
}
