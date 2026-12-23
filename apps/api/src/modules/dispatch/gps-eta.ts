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
      start.minutesFromOrigin +
      (end.minutesFromOrigin - start.minutesFromOrigin) * fraction;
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

  const scheduledRemaining =
    route[destinationIndex]!.minutesFromOrigin - closest.progressMinutes;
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
