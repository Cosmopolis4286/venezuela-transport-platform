import type { BookingStatus, Pickup, TripDelay, TripSummary } from './bookings.js';
import type {
  FleetVehicle,
  VehicleAmenity,
  VehicleAvailability,
  VehicleDocumentStatus,
} from './fleet.js';
import type {
  Departure,
  ServiceClass,
  ServiceNotice,
  StopSummary,
  TransportMode,
} from './network.js';
import type { Organization } from './organizations.js';
import type { DriverLive } from './live-map.js';

/** The vehicle and driver of a trip, as shown on trip lists. */
export type TripVehicle = Pick<FleetVehicle, 'id' | 'plate' | 'label'>;

/** The unit of a bus trip, with what it offers passengers (air, Wi-Fi, water…; ADR-279). */
export type AssignedVehicle = TripVehicle & Pick<FleetVehicle, 'amenities'>;

export interface TripDriver {
  userId: string;
  firstName: string | null;
  lastName: string | null;
}

/**
 * `GET /organizations/:id/dispatch?date=` — every departure the organization runs that day (from
 * its published schedules), whether or not anyone has booked it, with its assignment.
 */
export interface DispatchBoard {
  date: string;
  departures: DispatchDeparture[];
  /** Active vehicles that can be assigned, with a warning when their documents need attention. */
  vehicles: (AssignedVehicle & {
    mode: TransportMode;
    seatLayoutId: string | null;
    documentAlert: VehicleDocumentStatus | null;
    /** Only `available` ones can be assigned (ADR-146). */
    availability: VehicleAvailability;
  })[];
  /** Members whose role drives (`trips.drive`). */
  drivers: TripDriver[];
}

export interface DispatchDeparture {
  scheduleId: string;
  serviceDate: string;
  /** Null until the first booking or assignment creates the trip. */
  tripId: string | null;
  route: { id: string; name: string };
  /** Only vehicles of the route's mode fit. */
  mode: TransportMode;
  /** Leaves the route's origin / reaches its last stop (local ISO timestamps). */
  departsAt: string;
  arrivesAt: string;
  serviceClass: ServiceClass;
  /** What the line promises on this service (ADR-282); the board warns when a unit lacks it (ADR-284). */
  amenities: VehicleAmenity[];
  /** Seat map of the departure; only vehicles with this layout (or none) fit. */
  seatLayoutId: string | null;
  capacity: number;
  soldSeats: number;
  heldSeats: number;
  vehicle: TripVehicle | null;
  driver: TripDriver | null;
  /** When the driver marked the departure and the arrival (UTC ISO); null until then. */
  departedAt: string | null;
  arrivedAt: string | null;
  /** Explicit carrier confirmation for this date; null until confirmed. */
  confirmedAt: string | null;
  operationalStatus: 'pending' | 'confirmed' | 'vehicle_unavailable';
  /** The operator cancelled this departure: why and when; null otherwise. */
  cancellation: { reason: string; at: string } | null;
  /** Announced late (ADR-142); null when on time. */
  delay: TripDelay | null;
}

/** `POST /organizations/:id/dispatch/confirm`: explicitly confirms one departure on one date. */
export interface ConfirmDepartureRequest {
  scheduleId: string;
  serviceDate: string;
}

/**
 * `POST /organizations/:id/dispatch/cancel` — cancels one departure before it leaves. Every held
 * or paid booking is cancelled; paid ones are refunded in full (by whoever collected the money).
 */
export interface CancelDepartureRequest {
  scheduleId: string;
  serviceDate: string;
  /** Shown to the passengers. */
  reason: string;
}

/**
 * `POST /organizations/:id/dispatch/move` (`operations.dispatch`): a backup car (ADR-055). Moves
 * the passengers of one departure (all, or the bookings given) to another departure of the same
 * route and day, keeping each seat when it is free there; nobody pays again.
 */
export interface MovePassengersRequest {
  fromTripId: string;
  scheduleId: string;
  serviceDate: string;
  /** Only these bookings; all the departure's held and paid bookings when omitted. */
  bookingIds?: string[];
}

export interface MovePassengersResult {
  /** The departure they now travel on. */
  tripId: string;
  moved: number;
  /** Not moved: a passenger already boarded, or the new departure does not serve their stops. */
  skipped: { bookingCode: string; reason: 'boarded' | 'not_served' | 'empty_seats' }[];
}

/**
 * `POST /organizations/:id/dispatch/service-notice` (`operations.dispatch`): says a route is not
 * running (`reason`) or that it runs again (`reason: null`) — ADR-058.
 */
export interface SetServiceNoticeRequest {
  routeId: string;
  /** Shown to passengers, 5 to 200 characters; null lifts the notice. */
  reason: string | null;
}

export interface SetServiceNoticeResult {
  serviceNotice: ServiceNotice | null;
  /** Passengers told: ticket holders when a notice is set, the waitlist when the route resumes. */
  notified: number;
}

/**
 * `POST /organizations/:id/dispatch/delay` — announces that one departure leaves `minutes` late
 * (5 to 240), or that it is back on time (`minutes: 0`). Ticket holders are told — ADR-142.
 */
export interface SetDepartureDelayRequest {
  tripId: string;
  minutes: number;
  /** Optional, up to 200 characters. */
  reason?: string | null;
}

export interface SetDepartureDelayResult {
  delay: TripDelay | null;
  /** Passengers told. */
  notified: number;
}

export interface CancelDepartureResult {
  tripId: string;
  /** Bookings cancelled (held and paid). */
  cancelledBookings: number;
  /** Paid bookings now waiting for their refund. */
  refundsDue: number;
}

/**
 * `PUT /organizations/:id/dispatch/assignment` — sets (or clears, with null) the vehicle and the
 * driver of one departure. Creates the trip if nobody has booked it yet.
 */
export interface AssignTripRequest {
  scheduleId: string;
  serviceDate: string;
  vehicleId: string | null;
  driverUserId: string | null;
}

/** `GET /me/driving` — trips assigned to the signed-in driver, from 12 hours ago on. */
export interface DriverTrip extends Omit<TripSummary, 'vehicle' | 'driver'> {
  /** `operatedByPlatform`: an independent driver's line, whose trips the driver may give back (ADR-205). */
  organization: Pick<Organization, 'id' | 'legalName' | 'tradeName' | 'operatedByPlatform'>;
  departsAt: string;
  arrivesAt: string;
  from: StopSummary;
  to: StopSummary;
  vehicle: TripVehicle | null;
  /** The route's live map and whether this trip is sharing its position now (ADR-062). */
  live: DriverLive;
  /** "Sale cuando se llena" (ADR-132): paid passengers vs the minimum; null for fixed times. */
  fillToDepart: Departure['fillToDepart'];
  /** The driver published it themselves ("Voy saliendo" or scheduled): they may cancel it (ADR-323). */
  ownDeparture: boolean;
}

/** `GET /me/driving/:tripId/passengers` — who boards and alights where, for the driver. */
export interface DriverManifest extends DriverTrip {
  /** Free seats paid for by a passenger (ADR-220): nobody boards in them; the car may leave now. */
  emptySeatsPaid: number;
  /**
   * The route's stops in order, from where the trip starts: the pickup list goes stop by stop
   * (ADR-052). `arrivedAt` is when the driver said "Llegué" there (UTC ISO), null before.
   */
  stops: (StopSummary & { arrivedAt: string | null })[];
  passengers: {
    seatNumber: string;
    firstName: string;
    lastName: string;
    bookingStatus: BookingStatus;
    from: StopSummary;
    to: StopSummary;
    boardedAt: string | null;
    /** Picked up at their door near `from` (ADR-054); null at the stop. */
    pickup: Pickup | null;
    /** Under 18 (ADR-247); `minorAuthorized`: travelling without an adult in the booking. */
    minor: boolean;
    minorAuthorized: boolean;
  }[];
}

/**
 * A driver marks the trip: `POST /me/driving/:tripId/depart` (from 2 hours before the scheduled
 * departure) and then `…/arrive`. Once departed, passengers can no longer cancel.
 */
export const DEPART_EARLY_HOURS = 2;

/**
 * `POST /me/driving/:tripId/stops/:stopId/arrived`: the driver is at a stop (ADR-052). The
 * passengers who board there and have not boarded get a notice; the driver's screen counts down
 * this long. Said again at the same stop, nobody is notified twice.
 */
export const WAIT_AT_STOP_MINUTES = 2;

/** Seats a driver offers with "Voy saliendo" (ADR-056), e.g. 3 or 4 in a car. */
export const DRIVER_DEPARTURE_MAX_SEATS = 6;
/** How far ahead a driver may publish a departure. */
export const DRIVER_DEPARTURE_AHEAD_HOURS = 6;

/** `GET /me/driving/routes`: routes where the driver may publish a departure (ADR-056). */
export interface DriverRouteOption {
  id: string;
  name: string;
  organization: { id: string; name: string };
  /** An independent driver's line: departures may also be scheduled on a later day (ADR-323). */
  scheduling: boolean;
  from: StopSummary;
  to: StopSummary;
}

/**
 * `POST /me/driving/departures` ("Voy saliendo", ADR-056): a departure today on an enabled route,
 * driven by the driver, sold at the route's fares until it leaves.
 */
export interface PublishDepartureRequest {
  routeId: string;
  /** `HH:MM` at the route's origin; today from now to 6 hours ahead, any time on a later day. */
  departureTime: string;
  seats: number;
  /**
   * A later day, up to `DRIVER_SCHEDULED_AHEAD_DAYS` ahead (ADR-323): only independent drivers on
   * the platform's line, with their own vehicle. Omitted (or today): "Voy saliendo".
   */
  serviceDate?: string;
}

/** How many days ahead an independent driver may schedule a departure (ADR-323). */
export const DRIVER_SCHEDULED_AHEAD_DAYS = 14;
/** Departures an independent driver may have scheduled and not yet left at once (ADR-323). */
export const DRIVER_SCHEDULED_MAX_OPEN = 5;

/** How many days ahead (today included) an independent driver may take a free departure. */
export const DRIVER_CLAIM_AHEAD_DAYS = 2;

/**
 * `GET /me/driving/open`: departures of a line the platform runs (independent drivers) that have
 * no driver yet, which the driver may take with their own vehicle (ADR-205).
 */
export interface OpenDeparture {
  scheduleId: string;
  /** `YYYY-MM-DD`, Venezuelan calendar day. */
  serviceDate: string;
  route: { id: string; name: string };
  organization: { id: string; name: string };
  from: StopSummary;
  to: StopSummary;
  mode: string;
  departsAt: string;
  arrivesAt: string;
  seats: number;
  /** The driver's own vehicle that would run it; null when none fits the route. */
  vehicle: { id: string; plate: string; label: string | null } | null;
}

/** `POST /me/driving/claims`: take a free departure; the first request wins. */
export interface ClaimDepartureRequest {
  scheduleId: string;
  serviceDate: string;
}

/**
 * `POST /me/driving/:tripId/depart|arrive`: `at` is when the driver tapped it, if marked without
 * signal and sent later (see `offlineTime`); now by default.
 */
export interface MarkTripRequest {
  at?: string;
}

/** `GET /me/driving/summary?days=7|30` (ADR-151): what the driver did in the last days. */
export const DRIVER_SUMMARY_DAYS = [7, 30] as const;

export interface DriverSummaryDay {
  /** Venezuelan day, `YYYY-MM-DD`. */
  date: string;
  /** Bus or car trips finished that day, and the passengers they carried. */
  trips: number;
  passengers: number;
  /** Taxi or moto rides completed that day. */
  rides: number;
}

export interface DriverSummary {
  from: string;
  to: string;
  /** Every day of the range, oldest first (quiet days too). */
  days: DriverSummaryDay[];
  totals: {
    trips: number;
    passengers: number;
    rides: number;
    /** Fares of the completed rides, per currency (what the passenger paid the driver). */
    ridesFares: { currency: string; amount: string }[];
  };
}

/** What happened to one departure, for the dispatchers (ADR-255). */
export const DISPATCH_HISTORY_ACTIONS = [
  'trip.assigned',
  'trip.operationally_confirmed',
  'trip.delayed',
  'trip.delay_cleared',
  'trip.passengers_moved',
  'trip.cancelled',
  'trip.claimed_by_driver',
  'trip.released_by_driver',
] as const;
export type DispatchHistoryAction = (typeof DISPATCH_HISTORY_ACTIONS)[number];

export const DISPATCH_HISTORY_LABELS: Record<DispatchHistoryAction, string> = {
  'trip.assigned': 'Asignó',
  'trip.operationally_confirmed': 'Confirmó la salida',
  'trip.delayed': 'Avisó un retraso',
  'trip.delay_cleared': 'Quitó el retraso',
  'trip.passengers_moved': 'Movió a los pasajeros',
  'trip.cancelled': 'Canceló la salida',
  'trip.claimed_by_driver': 'El conductor tomó la salida',
  'trip.released_by_driver': 'El conductor soltó la salida',
};

/** `GET /organizations/:id/dispatch/history?tripId=`: newest first, at most 30. */
export interface DispatchHistoryEntry {
  /** UTC ISO. */
  at: string;
  action: DispatchHistoryAction;
  /** Who did it; null for the system or a deleted account. */
  actor: { firstName: string | null; lastName: string | null } | null;
  /** For an assignment: the vehicle (plate and label) and driver it left (null when cleared). */
  vehicle: string | null;
  driver: string | null;
  minutes: number | null;
  reason: string | null;
}
