import { ROUTE_GEOMETRY_MAX_POINTS, type RoutePoint } from '@vtp/shared-types';

/** Why a file was refused; the code is stable, the message is for the person who loaded it. */
export class GeometryError extends Error {
  constructor(
    readonly reason: 'EMPTY' | 'FORMAT' | 'TOO_FEW_POINTS' | 'OUT_OF_RANGE' | 'TOO_MANY_POINTS',
    message: string,
  ) {
    super(message);
  }
}

/** Venezuela with some margin: a track outside it almost always has latitude and longitude swapped. */
const BOUNDS = { minLat: 0.5, maxLat: 12.8, minLng: -73.6, maxLng: -59.4 };
/** Far more than any real file (3 MB): a guard against abuse, not a limit anyone meets. */
const MAX_INPUT_POINTS = 200_000;
const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Reads a GPX (track or route) or GeoJSON (LineString, MultiLineString, Feature, collection). */
export function parseRouteFile(text: string): RoutePoint[] {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new GeometryError('EMPTY', 'The file is empty');
  const points = trimmed.startsWith('{') ? parseGeoJson(trimmed) : parseGpx(trimmed);
  if (points.length > MAX_INPUT_POINTS) {
    throw new GeometryError('TOO_MANY_POINTS', 'The track has too many points');
  }
  return points;
}

function parseGpx(text: string): RoutePoint[] {
  if (!/<gpx[\s>]/i.test(text)) {
    throw new GeometryError('FORMAT', 'The file is not a GPX or GeoJSON track');
  }
  const read = (tag: 'trkpt' | 'rtept'): RoutePoint[] => {
    const points: RoutePoint[] = [];
    for (const match of text.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))) {
      const attributes = match[1] ?? '';
      const lat = /\blat\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1];
      const lng = /\blon\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1];
      if (lat === undefined || lng === undefined) continue;
      points.push([Number(lat), Number(lng)]);
    }
    return points;
  };
  // A recorded track wins over a planned route when the file has both.
  const track = read('trkpt');
  return track.length > 0 ? track : read('rtept');
}

function parseGeoJson(text: string): RoutePoint[] {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new GeometryError('FORMAT', 'The file is not valid JSON');
  }
  const lines: unknown[] = [];
  const collect = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const item = node as {
      type?: string;
      coordinates?: unknown;
      geometry?: unknown;
      features?: unknown;
      geometries?: unknown;
    };
    if (item.type === 'LineString') lines.push(item.coordinates);
    else if (item.type === 'MultiLineString' && Array.isArray(item.coordinates)) {
      lines.push(...item.coordinates);
    } else if (item.type === 'Feature') collect(item.geometry);
    else if (item.type === 'FeatureCollection' && Array.isArray(item.features)) {
      item.features.forEach(collect);
    } else if (item.type === 'GeometryCollection' && Array.isArray(item.geometries)) {
      item.geometries.forEach(collect);
    }
  };
  collect(root);
  const points: RoutePoint[] = [];
  for (const line of lines) {
    if (!Array.isArray(line)) continue;
    for (const position of line) {
      // GeoJSON positions are [longitude, latitude(, altitude)].
      if (
        Array.isArray(position) &&
        typeof position[0] === 'number' &&
        typeof position[1] === 'number'
      ) {
        points.push([position[1], position[0]]);
      }
    }
  }
  return points;
}

/** Checks the points are real coordinates inside the country, and that there is a line. */
export function assertRouteTrack(points: readonly RoutePoint[]): void {
  if (points.length < 2) {
    throw new GeometryError('TOO_FEW_POINTS', 'The track needs at least two points');
  }
  for (const [lat, lng] of points) {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < BOUNDS.minLat ||
      lat > BOUNDS.maxLat ||
      lng < BOUNDS.minLng ||
      lng > BOUNDS.maxLng
    ) {
      throw new GeometryError(
        'OUT_OF_RANGE',
        'The track has points outside Venezuela (latitude and longitude may be swapped)',
      );
    }
  }
}

/** Distance in meters along the earth between two nearby points. */
export function metersBetween(a: RoutePoint, b: RoutePoint): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]) * Math.cos(rad((a[0] + b[0]) / 2));
  return Math.hypot(dLat, dLng) * EARTH_RADIUS_M;
}

/** Length of the track in kilometers, to one decimal. */
export function trackLengthKm(points: readonly RoutePoint[]): number {
  let meters = 0;
  for (let i = 1; i < points.length; i += 1) meters += metersBetween(points[i - 1]!, points[i]!);
  return Math.round(meters / 100) / 10;
}

/** Distance from `p` to the segment `a`–`b`, in meters, on a plane around the segment. */
function distanceToSegment(p: RoutePoint, a: RoutePoint, b: RoutePoint): number {
  const kx = Math.cos(rad(a[0])) * ((Math.PI / 180) * EARTH_RADIUS_M);
  const ky = (Math.PI / 180) * EARTH_RADIUS_M;
  const px = (p[1] - a[1]) * kx;
  const py = (p[0] - a[0]) * ky;
  const bx = (b[1] - a[1]) * kx;
  const by = (b[0] - a[0]) * ky;
  const lengthSquared = bx * bx + by * by;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / lengthSquared));
  return Math.hypot(px - t * bx, py - t * by);
}

/** Douglas–Peucker: drops the points that stay within `toleranceMeters` of the simplified line. */
function simplifyOnce(points: readonly RoutePoint[], toleranceMeters: number): RoutePoint[] {
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let farthestDistance = toleranceMeters;
    for (let i = first + 1; i < last; i += 1) {
      const distance = distanceToSegment(points[i]!, points[first]!, points[last]!);
      if (distance > farthestDistance) {
        farthest = i;
        farthestDistance = distance;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = true;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Keeps the shape with at most `maxPoints` points: starts at 5 m and doubles the tolerance until
 * it fits, so a short route keeps its detail and a long one stays light. Coordinates are rounded
 * to 5 decimals (about a meter).
 */
export function simplifyTrack(
  points: readonly RoutePoint[],
  maxPoints = ROUTE_GEOMETRY_MAX_POINTS,
): RoutePoint[] {
  // Repeated points (a stopped GPS) add nothing.
  const distinct = points.filter(
    (p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1],
  );
  let tolerance = 5;
  let result = simplifyOnce(distinct, tolerance);
  while (result.length > maxPoints && tolerance < 5000) {
    tolerance *= 2;
    result = simplifyOnce(distinct, tolerance);
  }
  return result.map(([lat, lng]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
}
