import type { PathPoint } from './off-route.js';

const METERS_PER_DEGREE = 111_320;

/** The road a route follows, with the distance driven from its start at every point (ADR-304). */
export interface Track {
  points: PathPoint[];
  /** Meters from the first point to each point; same length as `points`. */
  along: number[];
}

/** A point projected on the track: how far along it is, and how far from it. */
export interface TrackProjection {
  alongMeters: number;
  offMeters: number;
}

/** Builds the track from `[latitude, longitude]` pairs as stored; null when it has no line. */
export function buildTrack(pairs: readonly [number, number][]): Track | null {
  if (pairs.length < 2) return null;
  const points = pairs.map(([y, x]) => ({ x, y }));
  const along = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const cos = Math.cos((((a.y + b.y) / 2) * Math.PI) / 180);
    along.push(
      along[i - 1]! +
        Math.hypot((b.x - a.x) * METERS_PER_DEGREE * cos, (b.y - a.y) * METERS_PER_DEGREE),
    );
  }
  return { points, along };
}

/** The closest point of the track to `position`: meters along the track and meters off it. */
export function projectOnTrack(track: Track, position: PathPoint): TrackProjection {
  const cos = Math.cos((position.y * Math.PI) / 180);
  let best: TrackProjection = { alongMeters: 0, offMeters: Infinity };
  for (let i = 0; i < track.points.length - 1; i += 1) {
    const a = track.points[i]!;
    const b = track.points[i + 1]!;
    const ax = (a.x - position.x) * METERS_PER_DEGREE * cos;
    const ay = (a.y - position.y) * METERS_PER_DEGREE;
    const dx = (b.x - a.x) * METERS_PER_DEGREE * cos;
    const dy = (b.y - a.y) * METERS_PER_DEGREE;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, (-ax * dx - ay * dy) / length));
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.offMeters) {
      best = {
        alongMeters: track.along[i]! + t * (track.along[i + 1]! - track.along[i]!),
        offMeters: off,
      };
    }
  }
  return best;
}
