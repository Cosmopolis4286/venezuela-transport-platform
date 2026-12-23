import type { ApiErrorReason } from './errors.js';

/**
 * Progressive verification of passengers (ADR-223): nobody uploads documents to buy a ticket, but
 * the actions that cost an operator money if the passenger does not show up (reserving to pay
 * in cash on boarding) open up as the passenger proves reliable.
 */
export const PASSENGER_TRUST_TIERS = ['new', 'regular', 'trusted'] as const;
export type PassengerTrustTier = (typeof PASSENGER_TRUST_TIERS)[number];

/** Cash reservations: open at once, unboarded ones that block, and hours before closing (ADR-077). */
export const CASH_RESERVATIONS_OPEN = 2;
export const CASH_RESERVATION_NO_SHOW_LIMIT = 2;
export const CASH_RESERVATION_CLOSES_HOURS = 2;
/** Trusted passengers (boarded this many trips, none missed in 90 days) may hold one more. */
export const CASH_TRUSTED_TRIPS = 5;
export const CASH_TRUSTED_OPEN = 3;
/** A passenger who has never boarded reserves at most this many seats to pay in cash at once. */
export const CASH_NEW_MAX_SEATS = 2;

export function passengerTrustTier(input: {
  /** Bookings where at least one person boarded. */
  completedTrips: number;
  /** Cash reservations of the last 90 days that were never boarded. */
  missedCash90d: number;
}): PassengerTrustTier {
  if (input.completedTrips >= CASH_TRUSTED_TRIPS && input.missedCash90d === 0) return 'trusted';
  if (input.completedTrips >= 1) return 'regular';
  return 'new';
}

export interface CashRules {
  openLimit: number;
  /** Seats per reservation; null: no cap. */
  maxSeats: number | null;
  /** A verified phone is needed: the driver must be able to reach the passenger. */
  needsVerifiedPhone: boolean;
}

export function cashRules(tier: PassengerTrustTier): CashRules {
  switch (tier) {
    case 'new':
      return {
        openLimit: CASH_RESERVATIONS_OPEN,
        maxSeats: CASH_NEW_MAX_SEATS,
        needsVerifiedPhone: true,
      };
    case 'regular':
      return { openLimit: CASH_RESERVATIONS_OPEN, maxSeats: null, needsVerifiedPhone: false };
    case 'trusted':
      return { openLimit: CASH_TRUSTED_OPEN, maxSeats: null, needsVerifiedPhone: false };
  }
}

/** `GET /api/v1/me/cash-reservation`: what the passenger can do now, and what unlocks more. */
export interface CashEligibility {
  tier: PassengerTrustTier;
  completedTrips: number;
  /** Cash reservations open right now. */
  openNow: number;
  openLimit: number;
  maxSeats: number | null;
  phoneVerified: boolean;
  /** Why they cannot reserve to pay in cash right now; null when they can. */
  blockedBy: Extract<
    ApiErrorReason,
    | 'ACCOUNT_REQUIRED'
    | 'CASH_NEEDS_VERIFIED_PHONE'
    | 'CASH_RESERVATION_BLOCKED'
    | 'CASH_RESERVATION_LIMIT'
  > | null;
}
