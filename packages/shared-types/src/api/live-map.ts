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

/** `GET /me/bookings/:bookingId/live`: where the passenger's car is. */
export interface BookingLive {
  visibility: LiveMapVisibility;
  /** Null while the car has not left, has arrived, or is not sharing / has no signal. */
  position: LivePosition | null;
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
