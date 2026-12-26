import type { RoutePoint } from '@vtp/shared-types';

/**
 * The points of a route's track as SVG coordinates inside `width` × `height` (with `padding`),
 * keeping the real proportions of the land (a degree of longitude is shorter than one of latitude)
 * and north up. Used for the little preview in the panel, which has no map.
 */
export function previewPoints(
  points: readonly RoutePoint[],
  width: number,
  height: number,
  padding = 8,
): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const scaleLng = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLng - minLng) * scaleLng, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return points.map(([lat, lng]) => ({
    x: Math.round((offsetX + (lng - minLng) * scaleLng * scale) * 10) / 10,
    y: Math.round((offsetY + (maxLat - lat) * scale) * 10) / 10,
  }));
}
