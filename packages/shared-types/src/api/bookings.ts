import type { LineReviewStatus, Rating } from './reviews.js';
import type { InvoiceBuyer, InvoiceStatus } from './fiscal.js';
import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import type { AssignedVehicle, TripDriver } from './dispatch.js';
import type { IdentityDocumentType } from './onboarding.js';
import type { SeatMapShape, VehicleAmenity } from './fleet.js';
import type {
  Currency,
  Departure,
  RouteScope,
  ServiceClass,
  ServiceNotice,
  StopSummary,
  TransportMode,
} from './network.js';
import type { Organization } from './organizations.js';
import type { Payment } from './payments.js';
import type { RefundTier } from './settlements.js';

/**
 * Trips and bookings. A trip is one schedule on one service date; it is created the first time
 * someone books it and keeps a snapshot of the seat map, so later layout edits never move a seat
 * that was already sold. A seat is taken for the whole trip, whatever segment the passenger rides.
 */

export const MAX_SEATS_PER_BOOKING = 6;

/** Empty seats can be paid for only on vehicles of up to this many seats: a car, not a bus (ADR-219). */
export const EMPTY_SEATS_MAX_CAPACITY = 8;
/** Each empty seat costs this percentage of the fare, between these two limits; 100 by default. */
export const EMPTY_SEATS_MIN_PERCENT = 50;
export const EMPTY_SEATS_MAX_PERCENT = 100;
/** `GET/PUT /admin/empty-seats` (ADR-219): the default price of an empty seat. */
export interface EmptySeatsSettings {
  /** Percentage of the fare each empty seat costs when a schedule sets none (50 to 100). */
  percent: number;
}

/** Minutes the seats of an "empty seats" booking stay held waiting for payment (ADR-219). */
export const EMPTY_SEATS_HOLD_MINUTES = 5;

/** Minutes a seat stays reserved for the person who picked it while they fill in the form (ADR-175). */
export const SEAT_PICK_MINUTES = 5;

/** `PUT /trips/seat-picks` (public): the seats this browser or phone is looking at (ADR-175). */
export interface SeatPickRequest {
  scheduleId: string;
  serviceDate: string;
  fromStopId: string;
  toStopId: string;
  /** Random token the client keeps for this purchase; it identifies who holds the picks. */
  holder: string;
  /** Replaces the earlier picks of this holder on the trip; empty releases them. */
  seats: string[];
}

export interface SeatPickResult {
  seats: string[];
  /** When the picks run out; null with no seats. */
  expiresAt: string | null;
}

/**
 * `held` → seats reserved until `expiresAt` while the passenger pays. `confirmed` → paid, tickets
 * issued. `cancelled` by the passenger or operator. `expired` → the hold ran out unpaid.
 */
export const BOOKING_STATUSES = ['held', 'confirmed', 'cancelled', 'expired'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> =
  SHARED_MESSAGES.es.bookingStatus;

/** What the operator sells for one departure, as seen from a pair of stops. */
export interface TripAvailability {
  scheduleId: string;
  serviceDate: string;
  operator: Pick<Organization, 'id' | 'type' | 'legalName' | 'tradeName' | 'brandLogoUrl'>;
  route: { id: string; name: string };
  from: StopSummary;
  to: StopSummary;
  /** Local ISO with the Venezuelan offset. */
  departsAt: string;
  arrivesAt: string;
  serviceClass: ServiceClass;
  /** What the line promises on this service (ADR-282). */
  amenities: VehicleAmenity[];
  /** Seat map, or null when the schedule only has a seat count (seats are then `1`…`capacity`). */
  layout: SeatMapShape | null;
  capacity: number;
  /** Seat numbers already held or sold. */
  takenSeats: string[];
  /** Seats someone is filling in the form for right now (ADR-175); free again when it runs out. */
  pickedSeats: string[];
  /** Price per passenger for this pair of stops; null means it cannot be booked online. */
  fare: { amount: string; currency: Currency } | null;
  /** Platform service fee (percentage) added on top of the fares (ADR-029). */
  serviceFeeRate: string;
  /** False once the departure has left or the hold window cannot fit. */
  bookable: boolean;
  /** Frequency service: open tickets without seats (see `Departure`). */
  headwayMinutes: number | null;
  lastDepartsAt: string | null;
  mode: TransportMode;
  /** Trip packs pay only for urban and suburban routes. */
  scope: RouteScope;
  /** The operator accepts trip packs (a platform admin enables it). */
  acceptsTripPacks: boolean;
  /** Extra per passenger to be picked up at the door (ADR-054); null when not offered. */
  doorPickupSurcharge: string | null;
  /** The line says this route is not running now (ADR-058): `bookable` is false. */
  serviceNotice: ServiceNotice | null;
  /** Minutes the dispatcher announced the departure leaves late; absent or null: on time (ADR-184). */
  delayMinutes?: number | null;
  /**
   * What it costs to pay every free seat of this stretch to leave now or ride alone (ADR-219).
   * `seats` free seats (the buyer's own included) at `each` apiece (the fare times `percent`),
   * `fares` for all of them, in the fare's currency; null when the departure does not offer it or
   * no seat is free. With `n` passengers the empty seats are `seats - n`.
   */
  emptySeatsOffer?: { seats: number; each: string; fares: string; percent: number } | null;
  /**
   * The operator's refund tiers in force, to show before booking what cancelling returns (the
   * same list `Booking.refundPolicy` carries). Absent from older API versions.
   */
  refundPolicy?: RefundTier[];
}

export interface PassengerInput {
  /** Omitted on frequency departures: the ticket is open and the API numbers it. */
  seatNumber?: string;
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  /**
   * `YYYY-MM-DD`, only for a passenger under 18 (ADR-247). A passenger without one is an adult.
   * Never sent back: the booking says `minor` instead.
   */
  birthDate?: string;
}

/** `POST /api/v1/bookings` — holds the seats for `BOOKING_HOLD_MINUTES`. */
export interface CreateBookingRequest {
  scheduleId: string;
  serviceDate: string;
  fromStopId: string;
  toStopId: string;
  passengers: PassengerInput[];
  /** Optional phone or WhatsApp to reach the buyer (guests have no e-mail). */
  contactPhone?: string;
  /**
   * Pays with one of the passenger's trip packs: one trip per seat, and the booking is confirmed
   * at once instead of held (ADR-028).
   */
  tripPackId?: string;
  /**
   * One random value per purchase attempt (ADR-183): sending the same request again, after a
   * lost answer or a double tap, returns the booking already made instead of creating another.
   */
  idempotencyKey?: string;
  /** The `holder` used in `PUT /trips/seat-picks`: the booking takes over those picks (ADR-175). */
  pickToken?: string;
  /**
   * Pick the passengers up at their door instead of at the stop, where the route offers it
   * (ADR-054): each pays the route's surcharge on top of the fare. Not with a trip pack.
   */
  pickup?: PickupRequest;
  /**
   * Also pay every free seat of the stretch, at the price `emptySeatsOffer` showed, so the car
   * leaves without waiting or without strangers (ADR-219). Online payment only.
   */
  buyEmptySeats?: boolean;
  /**
   * The buyer is the representative of the minors aged 12 to 17 who travel without an adult in
   * the booking and authorizes the trip (ADR-247).
   */
  minorAuthorization?: boolean;
  /**
   * What the passenger saw for the empty seats alone (`each` times the seats left after their own).
   * If the seats or the price changed meanwhile the API answers `RELOAD_AND_RETRY` instead of
   * charging something else.
   */
  expectedEmptyFares?: string;
}

/**
 * `POST /bookings/lookup` (public, ADR-168): the booking code and the ID number of any of its
 * passengers, to see the tickets from another browser or phone. The answer is the booking without
 * its payment.
 */
export interface LookupBookingRequest {
  code: string;
  documentNumber: string;
}

/**
 * What a person types in the public lookup, checked before asking the server: `vtp-7k3qxa`,
 * `VTP 7K3QXA` or `7K3QXA` → `VTP-7K3QXA`; null when it cannot be a booking code (ADR-176).
 */
export function parseLookupCode(input: string): string | null {
  const bare = input.trim().toUpperCase().replace(/[\s-]/g, '').replace(/^VTP/, '');
  return /^[A-Z0-9]{6}$/.test(bare) ? `VTP-${bare}` : null;
}

/**
 * An ID number as typed (`V-12.345.678`, `12345678`, a passport): without dots, spaces or
 * hyphens, 5 to 14 letters or digits; null otherwise.
 */
export function parseLookupDocument(input: string): string | null {
  const value = input.replace(/[\s.-]/g, '').toUpperCase();
  return /^[A-Z0-9]{5,14}$/.test(value) ? value : null;
}

/** `POST /me/bookings/:id/email`: e-mail the tickets' link of a paid booking (ADR-168). */
export interface EmailTicketsRequest {
  email: string;
  /** Language of the e-mail; defaults to Spanish. */
  locale?: 'es' | 'en' | 'pt-BR';
}

/** Where to pick the passengers up: a written reference, and the phone's location if shared. */
export interface PickupRequest {
  /** e.g. "Calle principal, frente a la bodega amarilla". */
  reference: string;
  latitude?: number;
  longitude?: number;
}

export interface Pickup {
  reference: string;
  latitude: number | null;
  longitude: number | null;
}

export interface BookingPassenger extends PassengerInput {
  /** The seat, or the ticket number of the day on an open ticket. */
  seatNumber: string;
  /** Per passenger, in the fare's currency. */
  fare: string;
  /** Under 18 on the day of the trip (ADR-247); the birth date itself is not sent back. */
  minor: boolean;
  /**
   * Issued once the booking is confirmed. `qr` is the payload to render as a QR code; `pin` the
   * 4 digits to say to the driver instead (ADR-052; null on older tickets).
   */
  ticket: { qr: string; pin: string | null; boardedAt: string | null } | null;
}

export interface Booking {
  id: string;
  /** Short code for the counter and the ticket, e.g. `VTP-7K3QXA`. */
  code: string;
  status: BookingStatus;
  trip: {
    id: string;
    scheduleId: string;
    serviceDate: string;
    departsAt: string;
    arrivesAt: string;
    /** Actual departure recorded by the assigned driver; null until marked. */
    departedAt: string | null;
    /** Actual arrival at this booking's destination stop, falling back to the trip's final arrival. */
    destinationArrivedAt: string | null;
    serviceClass: ServiceClass;
    /** Set when the operator cancelled the whole departure (every passenger is refunded in full). */
    cancellation: { reason: string } | null;
    /** The company says it leaves late (ADR-142); null when on time. */
    delay: TripDelay | null;
    /**
     * Set on an open ticket (frequency service): valid on any unit of the route that day, from
     * the booking's `departsAt` (first unit) to its `arrivesAt` (arrival of the last one).
     */
    headwayMinutes: number | null;
    /**
     * Who drives and in what, once the booking is paid and the company assigned them
     * ("Vecino verificado", ADR-053). `photo`: an approved photo is at
     * `GET /me/bookings/:id/driver-photo`. `rating`: the driver's stars from passengers, with an
     * average only from `RATING_PUBLIC_MIN_COUNT` ratings (ADR-073); a new driver has none yet.
     */
    driver: { name: string; photo: boolean; rating: Rating } | null;
    /** The unit's plate and what it offers (air, Wi-Fi, water…; ADR-279), once assigned. */
    vehicle: { plate: string; label: string | null; amenities: VehicleAmenity[] } | null;
  };
  operator: Pick<Organization, 'id' | 'type' | 'legalName' | 'tradeName' | 'brandLogoUrl'>;
  route: { id: string; name: string };
  from: StopSummary;
  to: StopSummary;
  passengers: BookingPassenger[];
  /** Free seats this booking also paid for (ADR-219); they are not passengers and have no ticket. */
  emptySeats?: number;
  /** What the passenger pays: the fares plus the service fee. */
  total: { amount: string; currency: Currency };
  /** The fares alone (what the operator earns), in the fare's currency. */
  fares: string;
  /**
   * The platform's service fee, on top of the fares; refunded in the same proportion as the fares
   * when the passenger cancels (ADR-029, ADR-329). Null on bookings made before the fee existed.
   */
  serviceFee: { amount: string; rate: string } | null;
  /** Only for `held`. */
  expiresAt: string | null;
  /** The payment in progress, or the one that confirmed (or must be refunded for) the booking. */
  payment: Payment | null;
  /**
   * Reserved without paying (ADR-077): the passenger pays the driver in cash when boarding.
   * `collected` turns true when the driver validates the ticket. Null for every other booking.
   */
  payOnBoarding: { collected: boolean } | null;
  /** The trip pack it was paid with; null when paid with money. */
  tripPack: { id: string; code: string } | null;
  /** Picked up at the door (ADR-054), with the surcharge per passenger included in the fares. */
  pickup: (Pickup & { surcharge: string }) | null;
  /**
   * The operator's refund tiers in force now, so the passenger sees them before paying. The
   * exact amount is quoted at cancellation time (`GET /me/bookings/:id/cancellation`).
   */
  refundPolicy: RefundTier[];
  /** Who the service-fee invoice is for, when the passenger asked for another name (ADR-031). */
  billing: InvoiceBuyer | null;
  /** Phone or WhatsApp the buyer left to be reached. */
  contactPhone: string | null;
  /** The platform's invoice for the service fee, once the booking is paid. */
  invoice: BookingInvoice | null;
  /** Reviewing the company after the trip (ADR-073). */
  review: LineReviewStatus;
  /** The earlier leg this booking connects from, when the passenger bought a journey with a change (ADR-201). */
  connection: BookingConnection | null;
  createdAt: string;
}

/** Minutes of margin to change vehicles before a delayed first leg counts as missing the next (ADR-201). */
export const CONNECTION_MARGIN_MINUTES = 10;

/** A booking that continues an earlier one of the same journey (ADR-201). */
export interface BookingConnection {
  fromBooking: { id: string; code: string; routeName: string };
  /** When the first leg is expected to arrive, counting the delay the company announced. */
  expectedArrival: string;
  /** The first leg is late enough that this departure may leave before the passenger arrives. */
  atRisk: boolean;
}

/** `GET /me/bookings/:id/connection-alternatives` (ADR-201): other ways to finish the journey. */
export interface ConnectionAlternatives {
  expectedArrival: string;
  /** Departures on the same stops, after the expected arrival; the soonest first. */
  departures: Departure[];
}

export interface BookingInvoice {
  status: InvoiceStatus;
  /** Set when issued. */
  number: string | null;
  controlNumber: string | null;
  issuedOn: string | null;
}

/**
 * `GET /admin/bookings/by-code/:code`: platform staff find a booking by the code a passenger
 * sends to support (WhatsApp, e-mail), with how to reach the passenger.
 */
export interface AdminBookingLookup {
  booking: Booking;
  customer: { name: string | null; email: string | null; phone: string | null };
}

/**
 * `PUT /me/bookings/:id/billing`: invoice the service fee to another name (or back to the first
 * passenger with `null`), while the invoice is not issued yet.
 */
export interface SetBookingBillingRequest {
  billing: InvoiceBuyer | null;
}

/** A departure announced late: minutes after its scheduled time, why (optional) and when (UTC ISO). */
export interface TripDelay {
  minutes: number;
  reason: string | null;
  at: string;
}

/** A trip as the operator sees it (`GET /organizations/:id/trips?date=`). */
export interface TripSummary {
  id: string;
  scheduleId: string;
  serviceDate: string;
  route: { id: string; name: string };
  departureTime: string;
  serviceClass: ServiceClass;
  capacity: number;
  /** Seats in confirmed bookings. */
  soldSeats: number;
  /** Seats in unexpired holds. */
  heldSeats: number;
  /** Assigned by a dispatcher. */
  vehicle: AssignedVehicle | null;
  driver: TripDriver | null;
  /** Marked by the driver when the bus leaves the origin and reaches the last stop (UTC ISO). */
  departedAt: string | null;
  arrivedAt: string | null;
  /** The operator cancelled this departure: why and when (UTC ISO); null otherwise. */
  cancellation: { reason: string; at: string } | null;
  delay: TripDelay | null;
}

/** `GET /organizations/:id/trips/:tripId/manifest` — passenger list for boarding. */
/** Most passengers a dispatcher can write down without a booking on one trip (ADR-319). */
export const MAX_WALK_INS_PER_TRIP = 80;

/** `POST /organizations/:id/trips/:tripId/walk-ins`: someone who boards without a booking. */
export interface RecordWalkInRequest {
  firstName: string;
  lastName: string;
  /** Both or none: many do not carry their ID at the counter. */
  documentType?: IdentityDocumentType;
  documentNumber?: string;
  /** Where they ride; omitted: the whole trip. Both stops belong to the route, in travel order. */
  fromStopId?: string;
  toStopId?: string;
}

/** `POST /organizations/:id/trips/:tripId/walk-ins/:walkInId/void` */
export interface VoidWalkInRequest {
  reason: string;
}

/** A passenger written down at the terminal with no booking (ADR-319): no seat, ticket or payment. */
export interface WalkIn {
  id: string;
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType | null;
  documentNumber: string | null;
  from: StopSummary | null;
  to: StopSummary | null;
  recordedAt: string;
  recordedBy: string;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface TripManifest extends TripSummary {
  /**
   * Free seats paid for with a confirmed booking (ADR-220): the car is theirs. They are not in
   * `passengers`: nobody boards in them.
   */
  emptySeatsPaid: number;
  /** Written down at the terminal with no booking, voided ones included (ADR-319). */
  walkIns: WalkIn[];
  passengers: (PassengerInput & {
    seatNumber: string;
    bookingCode: string;
    bookingStatus: BookingStatus;
    from: StopSummary;
    to: StopSummary;
    /** When the ticket was scanned at boarding. */
    boardedAt: string | null;
    /** Picked up at their door near `from` (ADR-054); null at the stop. */
    pickup: Pickup | null;
    /** Under 18: ask for the representative's authorization at boarding (ADR-247). */
    minor: boolean;
    /** The buyer declared the authorization when booking. */
    minorAuthorized: boolean;
  })[];
}
