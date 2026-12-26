export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Region extends LatLng {
  latitudeDelta: number;
  longitudeDelta: number;
}

/** The region that shows every point with some room around them, never tighter than `minDelta`. */
export function fitRegion(points: readonly LatLng[], padding: number, minDelta: number): Region {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  return {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(minDelta, (Math.max(...lats) - Math.min(...lats)) * (1 + padding)),
    longitudeDelta: Math.max(minDelta, (Math.max(...lngs) - Math.min(...lngs)) * (1 + padding)),
  };
}

/** Closer than this the GPS noise says nothing about where the car is facing. */
const MIN_MOVE_METERS = 8;
const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance in meters between two nearby points. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude) * Math.cos(rad((a.latitude + b.latitude) / 2));
  return Math.hypot(dLat, dLng) * EARTH_RADIUS_M;
}

/** Compass bearing in degrees (0 = north, clockwise) from `from` to `to`. */
export function bearingDegrees(from: LatLng, to: LatLng): number {
  const dLng = rad(to.longitude - from.longitude);
  const y = Math.sin(dLng) * Math.cos(rad(to.latitude));
  const x =
    Math.cos(rad(from.latitude)) * Math.sin(rad(to.latitude)) -
    Math.sin(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.cos(dLng);
  return ((((Math.atan2(y, x) * 180) / Math.PI) % 360) + 360) % 360;
}

/**
 * Where the car faces after it reported `next`: the direction it moved since `previous`, or the
 * heading it already had when it barely moved (a parked car must not spin with GPS noise).
 */
export function nextHeading(
  previous: { position: LatLng; heading: number } | undefined,
  next: LatLng,
): number {
  if (!previous) return 0;
  return distanceMeters(previous.position, next) < MIN_MOVE_METERS
    ? previous.heading
    : bearingDegrees(previous.position, next);
}

/** What a cluster stands for: the markers that fall in the same cell of the map. */
export interface Cluster<T extends LatLng> extends LatLng {
  /** More than one marker. */
  members: T[];
  key: string;
}

/**
 * Groups the markers that share a cell of `cellDegrees` (grid clustering): a lone marker stays as
 * it is and a crowd becomes one point at the average of its members. Cheap enough to run at every
 * render, and stable (the same cars always group the same way at the same zoom).
 */
export function clusterMarkers<T extends LatLng & { id: string }>(
  markers: readonly T[],
  cellDegrees: number,
): { singles: T[]; clusters: Cluster<T>[] } {
  const cells = new Map<string, T[]>();
  for (const marker of markers) {
    const key = `${Math.floor(marker.latitude / cellDegrees)}:${Math.floor(marker.longitude / cellDegrees)}`;
    const cell = cells.get(key);
    if (cell) cell.push(marker);
    else cells.set(key, [marker]);
  }
  const singles: T[] = [];
  const clusters: Cluster<T>[] = [];
  for (const [key, members] of cells) {
    if (members.length === 1) {
      singles.push(members[0]!);
      continue;
    }
    clusters.push({
      key,
      members,
      latitude: members.reduce((sum, m) => sum + m.latitude, 0) / members.length,
      longitude: members.reduce((sum, m) => sum + m.longitude, 0) / members.length,
    });
  }
  return { singles, clusters };
}
