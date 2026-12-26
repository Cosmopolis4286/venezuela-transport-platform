import { projectOnTrack, type Track } from './track.js';

export interface GpsEtaStop {
  stopId: string;
  minutesFromOrigin: number;
  location: { x: number; y: number } | null;
}

export interface GpsEtaRange {
  earliestAt: string;
  latestAt: string;
}

const METERS_PER_DEGREE = 111_320;
const MAX_DISTANCE_FROM_ROUTE_METERS = 2_000;
const NEAR_DESTINATION_METERS = 500;
const MAX_DELAY_MINUTES = 180;
const MAX_EARLY_MINUTES = 30;
/** A stop farther than this from the loaded track means the track is not this route's road. */
const MAX_STOP_OFF_TRACK_METERS = 1_500;

/**
 * Estimates a passenger's destination arrival from the latest GPS fix and the route's
 * stop-to-stop schedule. It returns null when geometry or timing is not reliable.
 */
export function estimateGpsEta(input: {
  position: { x: number; y: number };
  stops: GpsEtaStop[];
  destinationStopId: string;
  departedAt: Date;
  now?: Date;
  /** The road the route follows (ADR-304): progress is measured along it instead of between stops. */
  track?: Track | null;
}): GpsEtaRange | null {
  const destinationIndex = input.stops.findIndex(
    ({ stopId }) => stopId === input.destinationStopId,
  );
  if (destinationIndex < 1) return null;

  const route = input.stops.slice(0, destinationIndex + 1);
  if (route.some((stop) => !stop.location)) return null;
  for (let i = 1; i < route.length; i++) {
    if (route[i]!.minutesFromOrigin <= route[i - 1]!.minutesFromOrigin) return null;
  }

  const cos = Math.cos((input.position.y * Math.PI) / 180);
  const local = route.map((stop) => ({
    x: (stop.location!.x - input.position.x) * METERS_PER_DEGREE * cos,
    y: (stop.location!.y - input.position.y) * METERS_PER_DEGREE,
  }));
  const now = input.now ?? new Date();
  const elapsedMinutes = (now.getTime() - input.departedAt.getTime()) / 60_000;
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return null;

  const destination = local[destinationIndex]!;
  const destinationDistance = Math.hypot(destination.x, destination.y);
  if (destinationDistance <= NEAR_DESTINATION_METERS) {
    return {
      earliestAt: now.toISOString(),
      latestAt: new Date(now.getTime() + 5 * 60_000).toISOString(),
    };
  }

  if (input.track) {
    const onTrack = estimateAlongTrack(
      input.track,
      input.position,
      route,
      input.departedAt,
      input.now,
    );
    if (onTrack !== undefined) return onTrack;
  }

  let closest = {
    distance: Infinity,
    segment: -1,
    progressMinutes: 0,
    delayMinutes: Infinity,
  };
  for (let i = 0; i < local.length - 1; i++) {
    const a = local[i]!;
    const b = local[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1) continue;
    const rawFraction = (-a.x * dx - a.y * dy) / lengthSquared;
    const fraction = Math.max(0, Math.min(1, rawFraction));
    const distance = Math.hypot(a.x + fraction * dx, a.y + fraction * dy);
    const beyondMeters = Math.max(0, rawFraction - 1) * Math.sqrt(lengthSquared);
    if (i === destinationIndex - 1 && beyondMeters > 500) continue;

    const start = route[i]!;
    const end = route[i + 1]!;
    const progressMinutes =
      start.minutesFromOrigin + (end.minutesFromOrigin - start.minutesFromOrigin) * fraction;
    const delayMinutes = elapsedMinutes - progressMinutes;
    if (delayMinutes > MAX_DELAY_MINUTES || delayMinutes < -MAX_EARLY_MINUTES) continue;

    // If a route crosses itself, prefer the nearby segment whose scheduled progress
    // fits the clock.
    const closer = distance < closest.distance - 100;
    const comparable = distance <= closest.distance + 100;
    if (closer || (comparable && Math.abs(delayMinutes) < Math.abs(closest.delayMinutes))) {
      closest = { distance, segment: i, progressMinutes, delayMinutes };
    }
  }
  if (closest.segment < 0 || closest.distance > MAX_DISTANCE_FROM_ROUTE_METERS) return null;

  const scheduledRemaining = route[destinationIndex]!.minutesFromOrigin - closest.progressMinutes;
  const remainingMinutes = scheduledRemaining + closest.delayMinutes;
  if (!Number.isFinite(remainingMinutes) || remainingMinutes <= 0) return null;

  // A range is more honest than a minute-perfect promise on roads with variable traffic.
  const uncertaintyMinutes = Math.max(5, remainingMinutes * 0.15);
  return {
    earliestAt: new Date(
      now.getTime() + Math.max(0, remainingMinutes - uncertaintyMinutes) * 60_000,
    ).toISOString(),
    latestAt: new Date(
      now.getTime() + (remainingMinutes + uncertaintyMinutes) * 60_000,
    ).toISOString(),
  };
}

/**
 * With the road: every stop and the car are placed along the track, and the car's progress is the
 * schedule interpolated by distance driven between the two stops it is between. Returns
 * `undefined` when the track does not fit the stops (a stop far from it, or stops out of order),
 * so the caller falls back to the straight lines between stops; `null` when the car is not on it.
 */
function estimateAlongTrack(
  track: Track,
  position: { x: number; y: number },
  route: GpsEtaStop[],
  departedAt: Date,
  nowInput?: Date,
): GpsEtaRange | null | undefined {
  const placed = route.map((stop) => projectOnTrack(track, stop.location!));
  if (placed.some((p) => p.offMeters > MAX_STOP_OFF_TRACK_METERS)) return undefined;
  for (let i = 1; i < placed.length; i++) {
    if (placed[i]!.alongMeters <= placed[i - 1]!.alongMeters) return undefined;
  }
  const car = projectOnTrack(track, position);
  if (car.offMeters > MAX_DISTANCE_FROM_ROUTE_METERS) return null;
  const last = placed.length - 1;
  // Not yet at the first stop or already past the destination: no estimate.
  if (car.alongMeters < placed[0]!.alongMeters - 500) return null;
  if (car.alongMeters > placed[last]!.alongMeters + 500) return null;
  const along = Math.max(
    placed[0]!.alongMeters,
    Math.min(placed[last]!.alongMeters, car.alongMeters),
  );
  let segment = 0;
  while (segment < last - 1 && along > placed[segment + 1]!.alongMeters) segment++;
  const from = placed[segment]!.alongMeters;
  const to = placed[segment + 1]!.alongMeters;
  const fraction = (along - from) / (to - from);
  const progressMinutes =
    route[segment]!.minutesFromOrigin +
    (route[segment + 1]!.minutesFromOrigin - route[segment]!.minutesFromOrigin) * fraction;

  const now = nowInput ?? new Date();
  const elapsedMinutes = (now.getTime() - departedAt.getTime()) / 60_000;
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return null;
  const delayMinutes = elapsedMinutes - progressMinutes;
  if (delayMinutes > MAX_DELAY_MINUTES || delayMinutes < -MAX_EARLY_MINUTES) return null;
  const remainingMinutes = route[last]!.minutesFromOrigin - progressMinutes + delayMinutes;
  if (!Number.isFinite(remainingMinutes) || remainingMinutes <= 0) return null;
  const uncertaintyMinutes = Math.max(5, remainingMinutes * 0.15);
  return {
    earliestAt: new Date(
      now.getTime() + Math.max(0, remainingMinutes - uncertaintyMinutes) * 60_000,
    ).toISOString(),
    latestAt: new Date(
      now.getTime() + (remainingMinutes + uncertaintyMinutes) * 60_000,
    ).toISOString(),
  };
}
