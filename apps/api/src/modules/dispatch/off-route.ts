export interface PathPoint {
  /** Longitude. */
  x: number;
  /** Latitude. */
  y: number;
}

const METERS_PER_DEGREE = 111_320;

/**
 * Meters from `position` to the closest point of the line through `path` (straight between
 * consecutive points). Distances are measured on a flat map around the position, which is exact
 * enough for a few kilometers (ADR-178). Null when the path has fewer than two points.
 */
export function metersOffRoute(position: PathPoint, path: PathPoint[]): number | null {
  if (path.length < 2) return null;
  const cos = Math.cos((position.y * Math.PI) / 180);
  // Local flat coordinates in meters, with the position at the origin.
  const local = path.map((point) => ({
    x: (point.x - position.x) * METERS_PER_DEGREE * cos,
    y: (point.y - position.y) * METERS_PER_DEGREE,
  }));
  let best = Infinity;
  for (let i = 0; i < local.length - 1; i++) {
    const a = local[i]!;
    const b = local[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    // Where the closest point falls on the segment (0 = a, 1 = b); a zero-length segment is a point.
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, (-a.x * dx - a.y * dy) / length));
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}
