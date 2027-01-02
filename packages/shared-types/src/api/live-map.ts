/**
 * Real-time map of the cars of a route (ADR-062). The line chooses who sees it and how its
 * drivers share where they are; nothing is stored beyond the last position of a trip in course.
 */

export const LIVE_MAP_VISIBILITIES = ['off', 'public', 'ticket_holders'] as const;
/** `off`: no map. `public`: anyone sees the cars on the way. `ticket_holders`: only the passenger sees their own car. */
export type LiveMapVisibility = (typeof LIVE_MAP_VISIBILITIES)[number];

export const LIVE_MAP_LABELS: Record<LiveMapVisibility, string> = {
  off: 'Sin mapa',
  public: 'Público: cualquiera ve los carros en camino',
  ticket_holders: 'Solo el pasajero con boleto ve su carro',
};

export const LIVE_SHARINGS = ['auto', 'driver'] as const;
/** `auto`: the car shares from the departure to the arrival (the driver can pause). `driver`: only when the driver turns it on. */
export type LiveSharing = (typeof LIVE_SHARINGS)[number];

export const LIVE_SHARING_LABELS: Record<LiveSharing, string> = {
  auto: 'Automática desde la salida hasta la llegada (el conductor puede pausar)',
  driver: 'Solo cuando el conductor la activa',
};

/** A position older than this is not shown: the car probably has no signal. */
export const LIVE_POSITION_MAX_AGE_SECONDS = 120;
/** How often the driver's app sends its position while sharing. */
export const LIVE_POSITION_EVERY_SECONDS = 10;

export interface LivePosition {
  latitude: number;
  longitude: number;
  /** UTC ISO of when the driver's phone read it. */
  updatedAt: string;
}

/** One car of a route on the way, with its free seats. No name or photo of the driver. */
export interface LiveVehicle {
  tripId: string;
  departsAt: string;
  seats: number;
  seatsAvailable: number;
  position: LivePosition;
}

/** `GET /routes/:routeId/live` (public). */
export interface RouteLive {
  routeId: string;
  routeName: string;
  visibility: LiveMapVisibility;
  /** Empty when the route shows no map to the public, or no car is sharing now. */
  vehicles: LiveVehicle[];
}

/** Why a live position is or is not currently available. */
export type BookingLiveStatus =
  'unavailable' | 'not_started' | 'paused' | 'no_signal' | 'sharing' | 'arrived';

/** Approximate arrival range for a passenger's destination, based on GPS progress. */
export interface BookingLiveEta {
  /** Earliest plausible arrival based on GPS progress and scheduled stop times. */
  earliestAt: string;
  /** Latest plausible arrival, allowing for traffic and route geometry. */
  latestAt: string;
  /** Timestamp of the GPS fix used to calculate this estimate. */
  updatedAt: string;
}

/** `GET /me/bookings/:bookingId/live`: where the passenger's car is. */
export interface BookingLive {
  visibility: LiveMapVisibility;
  status: BookingLiveStatus;
  /** Null while the car has not left, has arrived, or is not sharing / has no signal. */
  position: LivePosition | null;
  /** Null when route coordinates or GPS progress are not reliable. */
  eta: BookingLiveEta | null;
}

/** `POST /me/bookings/:bookingId/follow-link`: the private link a relative opens to follow the trip. */
export interface BookingFollowLink {
  /** The secret of `/<lang>/seguir/<token>`; whoever has it sees the trip until it arrives. */
  token: string;
}

/**
 * `GET /follow/:token` (public, no account): what a relative sees while the trip is on the way.
 * Route, times, the unit and its driver's first name (the passenger chose to share them) and the
 * car's position with the same rules as the passenger's own map. Never the passenger's data.
 */
export interface PublicFollow {
  line: string;
  from: string;
  to: string;
  departsAt: string;
  status: BookingLiveStatus;
  position: LivePosition | null;
  eta: BookingLiveEta | null;
  vehicle: { plate: string; label: string | null } | null;
  driverFirstName: string | null;
}

/** `PUT /me/driving/:tripId/position`. */
export interface DriverPositionRequest {
  latitude: number;
  longitude: number;
}

/** `PUT /me/driving/:tripId/sharing`: the driver pauses or resumes sharing (or turns it on). */
export interface DriverSharingRequest {
  on: boolean;
}

/** What a driver's trip says about the map: whether the route has one and if it is sharing now. */
export interface DriverLive {
  map: LiveMapVisibility;
  sharing: boolean;
}

/**
 * Public map of the taxis and motorcycle taxis available near a terminal (ADR-063). Each line
 * turns it on for its drivers; the limits below protect their privacy.
 */

/** Fewer drivers than this in the zone: no points are shown (one dot identifies a person). */
export const AVAILABILITY_MIN_DRIVERS = 2;
/** Drivers within this distance of the terminal count as available there. */
export const AVAILABILITY_RADIUS_KM = 5;
/** Points are rounded to this grid (about 550 m) and repeated cells are merged. */
export const AVAILABILITY_GRID_DEGREES = 0.005;
/** From this hour until `AVAILABILITY_NIGHT_UNTIL_HOUR` (Venezuelan time) only the count is shown. */
export const AVAILABILITY_NIGHT_FROM_HOUR = 21;
export const AVAILABILITY_NIGHT_UNTIL_HOUR = 5;
/** Public answers can be this old (seconds): a short cache, and a lag for the live public map. */
export const PUBLIC_MAP_LAG_SECONDS = 12;

/** Why the points are not shown even though drivers are available. */
export type AvailabilityHidden = 'night' | 'few';

/** `GET /taxi/terminals/:stopId/availability` (public). */
export interface TerminalAvailability {
  stopId: string;
  /** Available drivers of the lines that show it; 0 when no line does. */
  count: number;
  /** Approximate points (rounded, merged); empty when `hidden` is set. */
  points: { latitude: number; longitude: number }[];
  hidden: AvailabilityHidden | null;
}

/** `GET|PUT /organizations/:id/taxi/availability-map`. */
export interface AvailabilityMapSetting {
  on: boolean;
}

/** Approximates a coordinate to the public grid. */
export function roundToGrid(value: number): number {
  const rounded = Math.round(value / AVAILABILITY_GRID_DEGREES) * AVAILABILITY_GRID_DEGREES;
  return Math.round(rounded * 1e6) / 1e6;
}

/** Whether `hour` (0–23, Venezuelan time) is in the night window. */
export function isAvailabilityNight(hour: number): boolean {
  return hour >= AVAILABILITY_NIGHT_FROM_HOUR || hour < AVAILABILITY_NIGHT_UNTIL_HOUR;
}

/**
 * What the public sees of the available drivers (positions already near the terminal): the count,
 * and, only by day and with enough drivers, approximate merged points.
 */
export function publicAvailability(
  stopId: string,
  positions: { latitude: number; longitude: number }[],
  hour: number,
): TerminalAvailability {
  const count = positions.length;
  const hidden: AvailabilityHidden | null = isAvailabilityNight(hour)
    ? 'night'
    : count < AVAILABILITY_MIN_DRIVERS
      ? 'few'
      : null;
  if (hidden || count === 0) return { stopId, count, points: [], hidden: count ? hidden : null };
  const cells = new Map<string, { latitude: number; longitude: number }>();
  for (const p of positions) {
    const point = { latitude: roundToGrid(p.latitude), longitude: roundToGrid(p.longitude) };
    cells.set(`${point.latitude},${point.longitude}`, point);
  }
  return { stopId, count, points: [...cells.values()], hidden: null };
}
