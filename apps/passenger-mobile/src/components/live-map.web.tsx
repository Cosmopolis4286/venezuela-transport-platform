import type { LiveMarker } from './live-map';

/** The web build has no native map. */
export function LiveMap(_: { markers: LiveMarker[]; label: string }) {
  return null;
}
