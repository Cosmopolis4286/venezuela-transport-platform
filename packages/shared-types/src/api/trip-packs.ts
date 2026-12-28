import type { Currency, StopSummary, TransportMode } from './network.js';
import type { PassengerInput } from './bookings.js';
import type { Payment } from './payments.js';

/**
 * Trip packs (ADR-028): trips on one fixed stretch (two stops, both directions) in one kind of
 * vehicle, bought in advance from the platform and spent when booking a departure of any operator
 * that accepts them. Packs expire and are not refunded (decided by the product owner); support may
 * extend one once for a justified reason (ADR-330).
 */

export const DEFAULT_TRIP_PACK_VALIDITY_DAYS = 60;

/**
 * Support extends a pack's validity once (ADR-330): between `minDays` and `maxDays` more days,
 * also when it expired less than `graceDays` ago. Always counted from the later of its expiry and
 * now.
 */
export const TRIP_PACK_EXTENSION = { minDays: 7, maxDays: 60, graceDays: 7 } as const;

/** Packs with trips left are reminded this many days before they expire. */
export const TRIP_PACK_EXPIRY_NOTICE_DAYS = 3;

export const TRIP_PACK_LIMITS = {
  minTrips: 2,
  maxTrips: 100,
  maxValidityDays: 365,
  /** Unused future bookings one pack can hold at a time (decided by the product owner). */
  maxFutureBookings: 4,
  /** With an "abono semanal" (ADR-057): a week there and back. */
  maxFutureBookingsWeek: 10,
  /** Packs one user can have waiting for payment at a time (so unpaid ones do not pile up). */
  maxUnpaid: 2,
  /** A bought pack waits this long for its payment before it is voided. */
  paymentHours: 24,
} as const;

/**
 * `pending_payment` → bought, waiting for the money. `active` → usable until `expiresAt`.
 * `exhausted` (no trips left), `expired` (unused trips are lost) and `cancelled` (never paid)
 * are final.
 */
export const TRIP_PACK_STATUSES = [
  'pending_payment',
  'active',
  'exhausted',
  'expired',
  'cancelled',
] as const;
export type TripPackStatus = (typeof TRIP_PACK_STATUSES)[number];

/** What the platform sells: `GET /trip-pack-products` (public) and the admin catalog. */
export interface TripPackProduct {
  id: string;
  zone: { id: string; name: string };
  /** The two ends of the stretch; the pack works in both directions. */
  stops: [StopSummary, StopSummary];
  mode: TransportMode;
  trips: number;
  price: string;
  currency: Currency;
  /** `price ÷ trips`, two decimals. */
  unitPrice: string;
  validityDays: number;
  /**
   * The most the platform pays an operator per trip used, in the pack's currency; null: the
   * operator's fare, whatever it is (ADR-028). Protects the platform if fares go up after sale.
   */
  maxFare: string | null;
  /** Inactive products are not sold; packs already bought keep working. */
  active: boolean;
}

/** `POST /admin/trip-pack-products` and `PATCH …/:productId` (all optional on PATCH). */
export interface TripPackProductInput {
  zoneId: string;
  stopIds: [string, string];
  mode: TransportMode;
  trips: number;
  price: string;
  currency: Currency;
  validityDays?: number;
  /** Null or omitted on create: no cap. */
  maxFare?: string | null;
  active?: boolean;
}

/** A pack someone bought. The product's terms are copied at purchase and never change. */
export interface TripPack {
  id: string;
  /** Shown to the passenger and written in the payment concept, e.g. `PAQ-7K3QXA`. */
  code: string;
  productId: string;
  zone: { id: string; name: string };
  stops: [StopSummary, StopSummary];
  mode: TransportMode;
  trips: number;
  remaining: number;
  price: string;
  currency: Currency;
  unitPrice: string;
  validityDays: number;
  status: TripPackStatus;
  /** Until when a pending pack waits for its payment. */
  paymentDueAt: string | null;
  /** Set when it is paid: activation + `validityDays`. */
  expiresAt: string | null;
  activatedAt: string | null;
  /** When support extended its validity (only once); null if never. */
  extendedAt: string | null;
  /** The payment being made or verified, or the one that paid it. */
  payment: Payment | null;
  createdAt: string;
}

/** Minutes before boarding until which a trip booked with a pack goes back to it if cancelled. */
export const TRIP_PACK_RETURN_MINUTES = 30;

/**
 * Whether `pack` can pay for this departure: active with trips left, the same kind of vehicle, an
 * urban or suburban route, the stretch in either direction, an operator that accepts packs, and boarding before
 * the pack expires. The API checks the same and the booking limits.
 */
export function packFits(
  pack: Pick<TripPack, 'status' | 'remaining' | 'mode' | 'stops' | 'expiresAt'>,
  departure: {
    mode: TransportMode;
    scope: 'interurban' | 'suburban';
    acceptsTripPacks: boolean;
    from: { id: string };
    to: { id: string };
    departsAt: string;
  },
  seats = 1,
): boolean {
  return (
    pack.status === 'active' &&
    pack.remaining >= seats &&
    departure.acceptsTripPacks &&
    pack.mode === departure.mode &&
    departure.scope === 'suburban' &&
    packCovers([pack.stops[0].id, pack.stops[1].id], departure.from.id, departure.to.id) &&
    pack.expiresAt !== null &&
    Date.parse(departure.departsAt) < Date.parse(pack.expiresAt)
  );
}

/** `POST /me/trip-packs` */
export interface BuyTripPackRequest {
  productId: string;
}

/** `price ÷ trips` with two decimals, rounded half up: `"20.00" ÷ 3` → `"6.67"`. */
export function unitPriceOf(price: string, trips: number): string {
  const cents = Math.round(Number(price) * 100);
  return (Math.round(cents / trips) / 100).toFixed(2);
}

/** Whether a pack of stretch `[a, b]` covers a trip from `from` to `to` (either direction). */
export function packCovers(stops: readonly [string, string], from: string, to: string): boolean {
  return (stops[0] === from && stops[1] === to) || (stops[0] === to && stops[1] === from);
}

/**
 * `POST /me/trip-packs/:packId/week` ("Abono semanal", ADR-057): books Monday to Friday of a week
 * with the pack, on the same departure every day (and, optionally, the same return), keeping the
 * same seat when free. Each day is a normal booking paid with the pack: cancelling one follows
 * the pack's rule (the trip goes back to the pack up to 30 minutes before).
 */
export interface BookWeekRequest {
  /** The Monday of the week, `YYYY-MM-DD`; by default the next Monday. */
  weekStart?: string;
  outbound: WeekLeg;
  /** The way back, e.g. San Félix → El Triunfo in the afternoon. */
  return?: WeekLeg;
  passenger: PassengerInput;
}

export interface WeekLeg {
  scheduleId: string;
  fromStopId: string;
  toStopId: string;
}

export interface BookWeekResult {
  weekStart: string;
  booked: { date: string; leg: 'outbound' | 'return'; bookingId: string; seatNumber: string }[];
  /** Days not booked and why (the API error code or reason, e.g. `SEAT_TAKEN`). */
  failed: { date: string; leg: 'outbound' | 'return'; reason: string }[];
}

/** The Monday after `today` (`YYYY-MM-DD`), the first day an "abono" books (ADR-057). */
export function nextMonday(today: string): string {
  const date = new Date(`${today}T12:00:00Z`);
  const days = (8 - date.getUTCDay()) % 7 || 7;
  return new Date(date.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Why support cannot extend a pack now, or null: it was already extended, it is not active (or
 * expired within `TRIP_PACK_EXTENSION.graceDays`), or no trips are left.
 */
export function tripPackExtensionProblem(
  pack: {
    status: TripPackStatus;
    remaining: number;
    expiresAt: string | null;
    extendedAt: string | null;
  },
  now: Date,
): 'PACK_ALREADY_EXTENDED' | 'PACK_NOT_EXTENDABLE' | null {
  if (pack.extendedAt) return 'PACK_ALREADY_EXTENDED';
  if (
    (pack.status !== 'active' && pack.status !== 'expired') ||
    pack.remaining < 1 ||
    !pack.expiresAt
  )
    return 'PACK_NOT_EXTENDABLE';
  const limit = Date.parse(pack.expiresAt) + TRIP_PACK_EXTENSION.graceDays * 86_400_000;
  return pack.status === 'expired' && now.getTime() > limit ? 'PACK_NOT_EXTENDABLE' : null;
}

/** `POST /admin/trip-packs/:code/extend` (support). */
export interface ExtendTripPackRequest {
  days: number;
  /** Why it is justified; kept in the audit log. */
  reason: string;
}

/** `GET /admin/trip-packs/:code`: what support sees before extending. */
export interface AdminTripPackLookup {
  pack: TripPack;
  /** Name of the passenger who owns it. */
  holder: string;
  /** Null when it can be extended; else the reason code. */
  problem: 'PACK_ALREADY_EXTENDED' | 'PACK_NOT_EXTENDABLE' | null;
}
