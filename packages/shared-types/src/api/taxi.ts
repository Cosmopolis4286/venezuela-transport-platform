import type { LineReviewStatus, Rating } from './reviews.js';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales.js';
import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import type { TripVehicle } from './dispatch.js';
import type { VehicleAmenity } from './fleet.js';
import type { Currency, StopSummary, TransportMode } from './network.js';
import type { Organization } from './organizations.js';

/**
 * Taxis to and from the terminals. A passenger asks for a taxi at a terminal; every active taxi
 * line that serves it sees the request, and the first driver (or dispatcher) to take it wins.
 * The line quotes the fare when it accepts; for now the passenger pays the driver directly.
 */

/**
 * `terminal`: to or from a terminal (intercity). `stretch`: on demand between two stops of a
 * zone (city or region), by taxi or motorcycle, now or at a set time, at the line's fixed fare for the
 * stretch (ADR-028).
 */
export const TAXI_RIDE_KINDS = ['terminal', 'stretch'] as const;
export type TaxiRideKind = (typeof TAXI_RIDE_KINDS)[number];

/** Kinds of vehicle that ride on demand. */
export const ON_DEMAND_MODES = ['car', 'motorcycle'] as const satisfies readonly TransportMode[];
export type OnDemandMode = (typeof ON_DEMAND_MODES)[number];

/** A ride booked for a time is offered from the moment it is asked, up to this far ahead. */
export const MAX_SCHEDULE_AHEAD_DAYS = 7;

/** `from_terminal`: picked up at the terminal. `to_terminal`: dropped off there. */
export const TAXI_DIRECTIONS = ['from_terminal', 'to_terminal'] as const;
export type TaxiDirection = (typeof TAXI_DIRECTIONS)[number];

export const TAXI_DIRECTION_LABELS: Record<TaxiDirection, string> =
  SHARED_MESSAGES.es.taxiDirection;

/**
 * `requested` → `accepted` (driver, vehicle and fare set) → `in_progress` (passenger on board) →
 * `completed`. A passenger may cancel before pickup; a line may release an accepted ride back to
 * `requested`. Requests nobody takes in `TAXI_REQUEST_MINUTES` become `expired`.
 */
export const TAXI_RIDE_STATUSES = [
  'requested',
  'accepted',
  'in_progress',
  'completed',
  'cancelled',
  'expired',
] as const;
export type TaxiRideStatus = (typeof TAXI_RIDE_STATUSES)[number];

export const TAXI_RIDE_STATUS_LABELS: Record<TaxiRideStatus, string> =
  SHARED_MESSAGES.es.taxiRideStatus;

/** Statuses in which a ride still needs something to happen. */
export const OPEN_TAXI_RIDE_STATUSES = ['requested', 'accepted', 'in_progress'] as const;

export const TAXI_REQUEST_MINUTES = 20;

/** How the ride was asked for: in the passenger app, or by staff for a WhatsApp chat (ADR-037). */
export const TAXI_CHANNELS = ['app', 'whatsapp'] as const;
export type TaxiChannel = (typeof TAXI_CHANNELS)[number];

/** A WhatsApp tracking link works this many days after the request (to follow, cancel, rate). */
export const TAXI_TRACKING_DAYS = 7;
export const MAX_TAXI_PASSENGERS = 6;

/** `GET /taxi/terminals` — terminals with at least one active taxi line. */
export type TaxiTerminal = StopSummary & { lines: number };

/** `POST /me/taxi-rides` */
export interface RequestTaxiRequest {
  /** Defaults to `terminal`. */
  kind?: TaxiRideKind;
  /** Terminal rides. */
  terminalStopId?: string;
  direction?: TaxiDirection;
  /** Stretch rides: both stops of one active zone, the kind of vehicle, and when. */
  fromStopId?: string;
  toStopId?: string;
  mode?: OnDemandMode;
  /** Omitted: now. ISO instant, up to `MAX_SCHEDULE_AHEAD_DAYS` ahead. */
  scheduledFor?: string;
  /**
   * Terminal rides: the other end of the ride. Stretch rides: where to pick the passenger up,
   * near the origin stop (no map: the line decides if it gets there). Optional for stretch rides:
   * left out, the pickup is the origin stop itself.
   */
  address?: string;
  notes?: string;
  /** A motorcycle carries one. */
  passengers: number;
  /**
   * Stretch rides: pay with one of the passenger's trip packs (one trip per passenger, spent when
   * asked; ADR-028). Omitted: the passenger pays the driver.
   */
  tripPackId?: string;
  /** Shown to the driver once accepted; defaults to the account's verified phone. */
  contactPhone?: string;
  /**
   * Where the passenger is, from the phone (optional; ADR-165). Only the line's driver sees it, on
   * the map, while the ride is open.
   */
  location?: { latitude: number; longitude: number };
}

/** A ride as its passenger sees it. */
/** A stretch request nobody has taken after this many minutes tells the passenger (ADR-321). */
export const TAXI_NO_DRIVER_NOTICE_MINUTES = 5;

/** A scheduled departure of the same stretch the passenger can book instead (ADR-321). */
export interface RideAlternative {
  scheduleId: string;
  /** Date the service leaves its origin (what the booking page asks for). */
  serviceDate: string;
  mode: TransportMode;
  operatorName: string;
  /** ISO-8601 with the Venezuelan offset. */
  departsAt: string;
  fare: { amount: string; currency: Currency } | null;
  seatsAvailable: number;
}

/**
 * What to offer a passenger whose stretch request found no driver (expired, or still open after
 * `TAXI_NO_DRIVER_NOTICE_MINUTES`): the next scheduled departures of the same two stops. The
 * client links to the departure search with these stops and date.
 */
export interface RideAlternatives {
  fromStopId: string;
  toStopId: string;
  /** Local date (`YYYY-MM-DD`) of the first departure shown. */
  date: string;
  departures: RideAlternative[];
}

export interface TaxiRide {
  id: string;
  kind: TaxiRideKind;
  status: TaxiRideStatus;
  /** Terminal rides. */
  terminal: StopSummary | null;
  direction: TaxiDirection | null;
  /** Stretch rides. */
  from: StopSummary | null;
  to: StopSummary | null;
  mode: OnDemandMode;
  /** Booked for this instant; null: as soon as possible. */
  scheduledFor: string | null;
  /** The trip pack that pays it; null: the passenger pays the driver. */
  tripPack: { id: string; code: string } | null;
  /**
   * Rides paid with a pack: the passenger tells the driver this code at pickup, and the driver
   * types it to start the ride (so a line cannot claim pack rides that never happened).
   */
  pickupCode: string | null;
  /**
   * Stretch rides a line took: cancelling is free until this instant; afterwards it costs
   * `lateCancellationFee`, paid on the next ride. Null when cancelling is free anyway.
   */
  freeCancellationUntil: string | null;
  lateCancellationFee: { amount: string; currency: Currency } | null;
  /**
   * When the driver is late (no pickup by then), cancelling is free again; null with no fee.
   * `RIDE_PICKUP_GRACE_MINUTES` after it was taken, or after the time asked.
   */
  lateCancellationEndsAt: string | null;
  /** Fees of earlier late cancellations the passenger pays the driver on this ride, in cash. */
  feesDue: { amount: string; currency: Currency }[];
  address: string;
  notes: string | null;
  passengers: number;
  fare: { amount: string; currency: Currency } | null;
  organization:
    (Pick<Organization, 'id' | 'legalName' | 'tradeName'> & { rating: Rating | null }) | null;
  driver: {
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    /** Their passengers' stars (ADR-044); null with too few ratings. */
    rating: Rating | null;
  } | null;
  vehicle: TripVehicle | null;
  /** What the car offers (air, Wi-Fi, water…, ADR-281); empty on a motorcycle or before it is taken. */
  vehicleAmenities: VehicleAmenity[];
  requestedAt: string;
  /** Until when a `requested` ride waits for a taxi. */
  expiresAt: string;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  channel: TaxiChannel;
  /** 1–5 once the passenger rated the finished ride. */
  rating: number | null;
  /** The ride has run long and the passenger has not said they are fine yet (ADR-230). */
  checkinDue: boolean;
  /** Stretch rides with no driver yet: other ways to make the trip; null when not applicable. */
  alternatives?: RideAlternatives | null;
  /** Reviewing the line (ADR-073). */
  lineReview: LineReviewStatus;
  /** While accepted or on board: where the driver is (if their app shares it) and when they arrive. */
  driverApproach: DriverApproach | null;
}

/** An open request as drivers and dispatchers see it before taking it: no contact details. */
export interface TaxiRequest {
  id: string;
  kind: TaxiRideKind;
  terminal: StopSummary | null;
  direction: TaxiDirection | null;
  from: StopSummary | null;
  to: StopSummary | null;
  mode: OnDemandMode;
  scheduledFor: string | null;
  /** Paid with a trip pack: the driver charges nothing. */
  paidWithPack: boolean;
  /** Cancellation fees the driver collects in cash on this ride, on top of the fare. */
  feesDue: { amount: string; currency: Currency }[];
  address: string;
  notes: string | null;
  passengers: number;
  passengerFirstName: string | null;
  /** The passenger's stars from drivers (ADR-073); null with too few ratings. */
  passengerRating: Rating | null;
  requestedAt: string;
  expiresAt: string;
  /** For a driver with a known location: km to the pickup point (nearest first); else null. */
  distanceKm: number | null;
}

/** A ride a line has taken, for its driver and dispatchers. */
export interface OperatorTaxiRide extends Omit<TaxiRequest, 'passengerRating'> {
  status: TaxiRideStatus;
  organizationId: string;
  passenger: { firstName: string | null; lastName: string | null; phone: string | null };
  /** Where the passenger shared their location, while the ride is accepted or on board (ADR-165). */
  passengerLocation: { latitude: number; longitude: number } | null;
  driver: { userId: string; firstName: string | null; lastName: string | null };
  vehicle: TripVehicle;
  fare: { amount: string; currency: Currency };
  acceptedAt: string;
  pickedUpAt: string | null;
  completedAt: string | null;
  /** The passenger's rating of the finished ride (1–5) and comment. */
  rating: number | null;
  ratingComment: string | null;
  /** What the driver gave the passenger (1–5), once. */
  passengerRating: number | null;
  /** Finished, inside the window and not rated yet (ADR-073). */
  canRatePassenger: boolean;
}

/** Taking a request: by the driver (`POST /me/taxi/rides/:id/accept`) or a dispatcher. */
export interface AcceptTaxiRideRequest {
  /** The driver's taxi line (drivers may belong to several). */
  organizationId: string;
  vehicleId: string;
  /** Terminal rides only: stretch rides cost the line's fixed fare for the stretch. */
  fareAmount?: string;
  fareCurrency?: Currency;
}

export interface AssignTaxiRideRequest extends Omit<AcceptTaxiRideRequest, 'organizationId'> {
  driverUserId: string;
}

/** `GET /me/taxi` — what a taxi driver needs on one screen. */
/**
 * A driver who goes online but stops opening the app is set offline after this long: requests go
 * only to drivers who are really there.
 */
export const DRIVER_ONLINE_TIMEOUT_MINUTES = 10;

/**
 * Nearby first (ADR-041): a request for now is offered during its first `TAXI_NEARBY_SECONDS`
 * only to online drivers whose location is within `TAXI_NEARBY_KM` of the pickup point; after
 * that (or right away when nobody is near, the pickup point has no location or the ride is for
 * later), to every online driver of the lines that serve it.
 */
export const TAXI_NEARBY_KM = 5;
export const TAXI_NEARBY_SECONDS = 45;
/** A driver's location older than this is not used (they may have moved or lost signal). */
export const DRIVER_LOCATION_MAX_AGE_MINUTES = 3;
/** Average city speed used for the arrival estimate, with a factor for streets not being straight. */
const ETA_KM_PER_HOUR = 25;
const ETA_ROUTE_FACTOR = 1.3;

/** Great-circle distance in km between two points (WGS 84). */
export function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Rough minutes to drive `km` in the city (at least 1). An estimate, not a promise. */
export function etaMinutes(km: number): number {
  return Math.max(1, Math.round(((km * ETA_ROUTE_FACTOR) / ETA_KM_PER_HOUR) * 60));
}

/**
 * `PUT /me/taxi/location`: an online driver's position, sent by the app every few seconds while
 * online. Only the last one is kept, and it is erased when the driver goes offline.
 */
export interface DriverLocationRequest {
  latitude: number;
  longitude: number;
  /** Meters, as the phone reports it. */
  accuracyMeters?: number;
}

/** Where the driver who took a ride is, for the passenger: distance and estimated arrival. */
export interface DriverApproach {
  latitude: number;
  longitude: number;
  updatedAt: string;
  /** From the driver to the pickup point; null once the passenger is on board. */
  distanceKm: number | null;
  etaMinutes: number | null;
  /** Where the driver picks the passenger up (the terminal or the stop), for the map; null on board. */
  pickup: { latitude: number; longitude: number } | null;
}

/** `PUT /me/taxi/availability`: take requests ("en línea") or stop ("desconectado"). */
export interface DriverAvailabilityRequest {
  online: boolean;
}

export interface DriverTaxiBoard {
  /**
   * Taking requests: only online drivers see `requests` (empty while offline), accept them and get
   * their notices. Each look at the board keeps them online.
   */
  online: boolean;
  /** When they went online this time; null while offline. */
  onlineSince: string | null;
  /** The ride the driver is on, or the next one due, if any (one at a time on the road). */
  current: OperatorTaxiRide | null;
  /** Rides booked for later that the driver took, soonest first. */
  upcoming: OperatorTaxiRide[];
  /** Open requests at the terminals the driver's lines serve, oldest first. */
  requests: TaxiRequest[];
  /** The driver's active taxi lines with their active vehicles. */
  lines: {
    organization: Pick<Organization, 'id' | 'legalName' | 'tradeName'>;
    vehicles: TripVehicle[];
  }[];
  /** Their passengers' ratings (ADR-044). */
  rating: DriverRating;
  /** Suspended from the independent drivers' line for low ratings, until the team reviews it. */
  suspension: { since: string; average: number | null } | null;
}

/**
 * Driver quality (ADR-044): the average of a driver's last `DRIVER_RATING_WINDOW` ratings counts
 * once there are `DRIVER_RATING_MIN_COUNT`. Below `DRIVER_RATING_WARN_BELOW` the driver is warned;
 * below `DRIVER_RATING_SUSPEND_BELOW`, an independent driver is suspended until the platform
 * reviews it, and the owners of any other line are told. After a suspension is lifted, only
 * newer ratings count.
 */
export const DRIVER_RATING_WINDOW = 30;
export const DRIVER_RATING_MIN_COUNT = 10;
export const DRIVER_RATING_WARN_BELOW = 4.3;
export const DRIVER_RATING_SUSPEND_BELOW = 4;

export interface DriverRating {
  /** Rounded to 2 decimals; null with no ratings yet. */
  average: number | null;
  /** Ratings counted (at most `DRIVER_RATING_WINDOW`). */
  count: number;
}

/** `GET /admin/driver-suspensions`: a driver suspended for low ratings, and its review. */
export interface DriverSuspension {
  id: string;
  driver: { userId: string; name: string; phone: string | null };
  line: { id: string; name: string };
  average: number | null;
  ratings: number;
  createdAt: string;
  liftedAt: string | null;
  liftNotes: string | null;
  /** The comments of their recent low ratings (1 or 2 stars), newest first. */
  comments: { rating: number; comment: string; ratedAt: string }[];
}

/** `POST /admin/driver-suspensions/:id/lift`: what was reviewed or agreed with the driver. */
export interface LiftDriverSuspensionRequest {
  notes: string;
}

/** `GET /organizations/:id/taxi` — dispatcher's view of a taxi line. */
export interface TaxiDispatchBoard {
  terminals: StopSummary[];
  requests: TaxiRequest[];
  /** Accepted and in-progress rides of the line, plus the ones finished today. */
  rides: OperatorTaxiRide[];
  drivers: {
    userId: string;
    firstName: string | null;
    lastName: string | null;
    busy: boolean;
    /** Taking requests right now in the transport app. */
    online: boolean;
  }[];
  vehicles: (TripVehicle & { busy: boolean })[];
}

/** A line's fixed fare for riding on demand between two stops (either way), by vehicle. */
export interface OnDemandFare {
  zoneId: string;
  stops: [StopSummary, StopSummary];
  mode: OnDemandMode;
  amount: string;
  currency: Currency;
}

/** `PUT /organizations/:id/taxi/stretch-fares` replaces all of them. */
export interface ReplaceOnDemandFaresRequest {
  fares: { stopIds: [string, string]; mode: OnDemandMode; amount: string; currency: Currency }[];
  /**
   * `onDemandFaresVersion` of the fares the person was editing. If someone else saved in between
   * the API answers 409 `FARES_CHANGED` instead of overwriting their work. Omitted: no check.
   */
  expectedVersion?: string;
  /**
   * The person confirms fares that are more than 50 % away from the official fare of their
   * stretch (`FARE_CONFIRM_MARGIN_PERCENT`). Without it the API answers 409
   * `FARE_FAR_FROM_OFFICIAL`.
   */
  confirmFarFromOfficial?: boolean;
}

/**
 * A short fingerprint of a line's fares (stops in storage order, mode, amount, currency; the
 * order of the list does not matter). The page computes it from what it shows and the API from
 * what is stored, so the two agree exactly when nobody saved in between. Not a security token.
 */
export function onDemandFaresVersion(
  fares: { stopIds: readonly [string, string]; mode: string; amount: string; currency: string }[],
): string {
  const text = fares
    .map(
      (f) =>
        `${f.stopIds[0]}:${f.stopIds[1]}:${f.mode}:${Number(f.amount).toFixed(2)}:${f.currency}`,
    )
    .sort()
    .join('|');
  // cyrb53: 53 bits, plenty to notice a change; no crypto needed (shared-types is framework-free).
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * `GET /taxi/stretch-options?from=&to=` (public): per vehicle, how many lines ride that stretch on
 * demand and their fares, so the passenger sees the price before asking.
 */
export interface StretchOption {
  mode: OnDemandMode;
  lines: number;
  currency: Currency;
  minFare: string;
  maxFare: string;
  /**
   * When drivers announced they will go from the first stop to the second one (soonest first, at
   * most `ANNOUNCEMENTS_SHOWN`); no names. Only with a direction asked for (ADR-323).
   */
  announced?: string[];
}

/** A driver's "hoy voy a Tucupita" (ADR-323): stays up this many active at a time. */
export const ANNOUNCEMENT_MAX_ACTIVE = 3;
/** ...for a departure at most this many hours ahead. */
export const ANNOUNCEMENT_MAX_HOURS = 12;
/** ...and it stays visible this long after the announced time, unless the driver cancels. */
export const ANNOUNCEMENT_GRACE_MINUTES = 30;
/** Passengers see at most this many announced departures per stretch. */
export const ANNOUNCEMENTS_SHOWN = 3;

/** A stretch a driver may announce: both stops in one selling zone, with a fare of their line. */
export interface AnnounceOption {
  from: StopSummary;
  to: StopSummary;
  mode: OnDemandMode;
}

export interface DriverAnnouncement {
  id: string;
  from: StopSummary;
  to: StopSummary;
  mode: OnDemandMode;
  departsAt: string;
  createdAt: string;
}

/** `GET /me/taxi/announcements`. */
export interface DriverAnnouncements {
  announcements: DriverAnnouncement[];
  options: AnnounceOption[];
}

/** `POST /me/taxi/announcements`. */
export interface CreateAnnouncementRequest {
  fromStopId: string;
  toStopId: string;
  mode: OnDemandMode;
  departsAt: string;
}

/**
 * `POST /me/taxi/rides/:id/complete`. `feesCollected: false`: the passenger did not pay the
 * pending cancellation fees; they stay owed for the next ride and the line is not charged them.
 */
export interface CompleteTaxiRideRequest {
  feesCollected?: boolean;
}

/** `POST /me/taxi/rides/:id/pickup`. `pickupCode`: required for rides paid with a pack. */
export interface PickUpTaxiRideRequest {
  pickupCode?: string;
}

/** Wrong pickup codes a ride accepts before it is locked. */
export const PICKUP_CODE_MAX_ATTEMPTS = 5;

/** `GET /me/taxi-fees`: late-cancellation fees the passenger still owes (paid on the next ride). */
export interface PendingRideFee {
  id: string;
  amount: string;
  currency: Currency;
  createdAt: string;
}

/** `PUT /organizations/:id/taxi/terminals` — where the line picks up and drops off. */
export interface ReplaceTaxiTerminalsRequest {
  stopIds: string[];
}

/** What the passenger should do next, in `locale`. */
/**
 * A stretch ride a line took should be picked up within this many minutes of being taken (or of
 * the time asked): later, the passenger cancels for free (the driver is late, ADR-030).
 */
export const RIDE_PICKUP_GRACE_MINUTES = 20;

/**
 * Rides left open (never picked up, or never completed) close on their own after these hours,
 * so the passenger is not blocked from asking for another one.
 */
export const RIDE_ABANDONED_HOURS = { accepted: 2, inProgress: 6 } as const;

/**
 * Safety check-in (ADR-230): a ride on board this long is asked "¿Todo bien?"; with no answer after
 * the grace, the platform team gets an alert as if the passenger had pressed the button.
 */
export const RIDE_CHECKIN_AFTER_MINUTES = 120;
export const RIDE_CHECKIN_GRACE_MINUTES = 15;

export function taxiRideHint(
  ride: Pick<TaxiRide, 'status' | 'direction'> & { kind?: TaxiRideKind },
  locale: Locale = DEFAULT_LOCALE,
): string {
  const hints = SHARED_MESSAGES[locale].taxiRideHint;
  if (ride.kind === 'stretch' && ride.status === 'requested') return hints.requestedStretch;
  if (ride.status !== 'accepted') return hints[ride.status];
  if (ride.kind === 'stretch') return hints.acceptedStretch;
  return ride.direction === 'from_terminal' ? hints.acceptedFromTerminal : hints.acceptedToTerminal;
}

/**
 * `POST /admin/taxi-rides` (ADR-037): platform staff ask for a taxi or motorcycle for someone who
 * wrote on WhatsApp. The person becomes a guest passenger; trip packs are app-only.
 */
export interface AssistedTaxiRequest extends Omit<
  RequestTaxiRequest,
  'contactPhone' | 'tripPackId'
> {
  customerName: string;
  customerPhone: string;
}

/** A ride asked for on WhatsApp, as staff see it, with the path of its public tracking page. */
export interface AssistedTaxiRide {
  ride: TaxiRide;
  customer: { name: string; phone: string };
  /** `/taxi/<token>` on the website (the web adds the language). */
  trackingPath: string;
}

/** `GET /taxi/track/:token`: what anyone with the link sees, without an account or phones. */
export interface PublicTaxiRide {
  kind: TaxiRideKind;
  status: TaxiRideStatus;
  mode: OnDemandMode;
  direction: TaxiDirection | null;
  /** Names: the terminal (terminal rides) or both stops (stretch rides). */
  terminal: string | null;
  from: string | null;
  to: string | null;
  scheduledFor: string | null;
  address: string;
  passengers: number;
  line: string | null;
  driverFirstName: string | null;
  vehicle: { plate: string; label: string | null } | null;
  /** What the car offers (ADR-281); empty on a motorcycle or before a driver takes the ride. */
  vehicleAmenities: VehicleAmenity[];
  fare: { amount: string; currency: Currency } | null;
  requestedAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
  /** Before the driver picks the person up (late-cancellation fees still apply, ADR-030). */
  canCancel: boolean;
  /** Completed and not rated yet. */
  canRate: boolean;
  /** Reviewing the line from the link (ADR-073). */
  lineReview: LineReviewStatus;
  /** While the driver comes to pick them up: estimated minutes, if the driver's app shares where they are. */
  etaMinutes: number | null;
  /** While the ride is open, the driver's last location, if their app shares it (ADR-041). */
  driverLocation: { latitude: number; longitude: number; updatedAt: string } | null;
  rating: number | null;
  /** Stretch rides with no driver yet: other ways to make the trip (ADR-321). */
  alternatives?: RideAlternatives | null;
}

/** Venezuela's emergency number (VEN 911): the SOS button calls it (ADR-043). */
export const EMERGENCY_PHONE = '911';

/**
 * `POST /me/taxi-rides/:id/share`: a read-only link to the ride for people the passenger trusts
 * (ADR-043). `path` goes after the website and the language: `/es/taxi/shared/<token>`.
 */
export interface ShareTaxiRideResponse {
  path: string;
}

/** Who pressed the emergency button. */
export type SafetyReporterRole = 'passenger' | 'driver';

/**
 * An emergency alert (SOS) of a taxi or motorcycle ride (ADR-043), for the platform team: who sent
 * it, the ride, both people's contacts and the driver's last location.
 */
export interface SafetyIncident {
  id: string;
  reporterRole: SafetyReporterRole;
  /** The platform raised it: the passenger did not answer a safety check-in (ADR-230). */
  automatic: boolean;
  createdAt: string;
  /** Who on the team took it (ADR-285), and when; null while nobody has. */
  claimedAt: string | null;
  claimedByName: string | null;
  /** Reminders sent to all platform staff because nobody took it. */
  escalations: number;
  /** Where the driver's app last was when it was sent, if it shared a location. */
  location: { latitude: number; longitude: number } | null;
  resolvedAt: string | null;
  resolvedNotes: string | null;
  ride: {
    id: string;
    status: TaxiRideStatus;
    mode: OnDemandMode;
    /** "Terminal → address" or "stop → stop". */
    route: string;
    address: string;
    plate: string | null;
    line: string | null;
    driver: { name: string; phone: string | null } | null;
    passenger: { name: string; phone: string | null };
  };
}

/** Minutes without anyone taking an emergency alert before staff are reminded, and the pace after. */
export const SAFETY_ESCALATION_MINUTES = 3;

/** `POST /admin/safety-incidents/:id/resolve`: what was done. */
export interface ResolveSafetyIncidentRequest {
  notes: string;
}

/** Rating a finished ride (app or link): 1 to 5 stars and an optional comment. */
export interface RateTaxiRideRequest {
  rating: number;
  comment?: string;
}

/**
 * Where the ride goes, in the direction of travel: "Terminal → Av. Bolívar", "Av. Bolívar →
 * Terminal", or between two stops "San Félix → Puerto Ordaz".
 */
export function taxiRideRoute(
  ride: Pick<TaxiRequest, 'direction' | 'address'> & {
    terminal: { name: string } | null;
    from: { name: string } | null;
    to: { name: string } | null;
  },
): string {
  if (ride.from && ride.to) return `${ride.from.name} → ${ride.to.name}`;
  const terminal = ride.terminal?.name ?? '?';
  return ride.direction === 'from_terminal'
    ? `${terminal} → ${ride.address}`
    : `${ride.address} → ${terminal}`;
}

/** `+584141234567` → `0414-1234567`, how Venezuelans write phone numbers; others unchanged. */
export function localPhone(e164: string): string {
  const match = /^\+58(\d{3})(\d{7})$/.exec(e164);
  return match ? `0${match[1]}-${match[2]}` : e164;
}
