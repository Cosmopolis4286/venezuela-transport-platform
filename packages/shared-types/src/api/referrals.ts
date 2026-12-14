/**
 * Referral program (ADR-113). A passenger shares a personal code; the friend enters it and gets
 * the platform's service fee waived on their next booking; when that friend's first booking is
 * paid, the person who invited them gets the same on theirs. The reward costs the platform only
 * the fee it would have earned from a customer it just gained, and no cash moves.
 */

/** Length of a personal code (letters and digits without look-alikes). */
export const REFERRAL_CODE_LENGTH = 7;
export const REFERRAL_CODE_PATTERN = /^[A-Z0-9]{7}$/;
/** A fee waiver can be used for this long after it was earned. */
export const REFERRAL_CREDIT_DAYS = 60;
/** The most waivers a person earns by inviting, per calendar month (Venezuelan time). */
export const REFERRER_CREDITS_PER_MONTH = 10;

/** `GET /me/referrals` */
export interface ReferralSummary {
  /**
   * The program is on (an administrator turns it on, ADR-113). Off: no code, no waivers and the
   * apps hide it; everything below is empty.
   */
  enabled: boolean;
  /** The code this person shares. */
  code: string;
  /** Someone's code was already applied to this account. */
  referredBy: boolean;
  /** A code can still be applied: none yet and no paid booking so far. */
  canApplyCode: boolean;
  /** People who joined with this person's code. */
  invited: number;
  /** Of those, how many paid a first booking (each one earned a waiver). */
  rewarded: number;
  /** Service-fee waivers ready to use on the next booking. */
  availableCredits: number;
  /** When the soonest one expires. */
  nextCreditExpiresAt: string | null;
  creditDays: number;
  monthlyCap: number;
}

/** `POST /me/referrals/apply` */
export interface ApplyReferralCodeRequest {
  code: string;
}

/** Normalizes what the person typed (case, spaces, dashes) into a code to look up. */
export function normalizeReferralCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** `GET /admin/referrals` and the answer of `PUT /admin/referrals`. */
export interface AdminReferralSettings {
  /** Off by default. */
  enabled: boolean;
  stats: {
    codes: number;
    /** People who joined with a code. */
    referrals: number;
    /** Of those, how many paid a first booking. */
    rewarded: number;
    creditsIssued: number;
    /** Waivers taken by a booking that was paid or is still held. */
    creditsUsed: number;
  };
  updatedAt: string | null;
}

/** `PUT /admin/referrals` */
export interface UpdateReferralSettingsRequest {
  enabled: boolean;
}
