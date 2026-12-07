/**
 * Access codes (ADR-061): a company's owner or administrator creates a driver who has no e-mail
 * with a one-use code; the driver types it once in the transport app and the session stays on
 * the phone. A lost phone gets a new code for the same account.
 */

import type { IdentityDocumentType } from './onboarding.js';
import type { OnDemandMode } from './taxi.js';

/** Letters and digits without look-alikes (no I, O, 0, 1): easy to read out and to type. */
export const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACCESS_CODE_LENGTH = 8;
/** A code can be used this many days after it is created. */
export const ACCESS_CODE_VALID_DAYS = 7;

export const ACCESS_CODE_STATUSES = ['pending', 'used', 'expired', 'revoked'] as const;
export type AccessCodeStatus = (typeof ACCESS_CODE_STATUSES)[number];

export const ACCESS_CODE_STATUS_LABELS: Record<AccessCodeStatus, string> = {
  pending: 'Sin usar',
  used: 'Usado',
  expired: 'Vencido',
  revoked: 'Anulado',
};

/** `POST /organizations/:id/access-codes` (`members.manage`): a driver role only. */
export interface CreateAccessCodeRequest {
  firstName: string;
  lastName: string;
  /** Gives a new code to a driver who already joined with one (lost phone); omit for a new driver. */
  userId?: string;
}

export interface AccessCode {
  id: string;
  firstName: string;
  lastName: string;
  /** Set when the code is for a driver who already joined (a reissue). */
  userId: string | null;
  status: AccessCodeStatus;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** What creating a code returns: the only time the code itself is shown. */
export interface CreatedAccessCode extends AccessCode {
  /** e.g. `K7QM-4XP2`. Give it to the driver now: it is not shown again. */
  code: string;
}

/** `POST /auth/access-code` (public): the driver's first sign-in on a phone. */
export interface UseAccessCodeRequest {
  code: string;
  client: 'transport';
  /** The screen showed that using the code accepts the Terms and Privacy Policy. */
  acceptTerms: true;
}

/**
 * `POST /admin/independent-access-codes` (`applications.review`): staff create the account of an
 * independent driver who has no e-mail, with a one-use code (ADR-065). The driver enters the code,
 * accepts the terms and fills in the usual application with the staff member beside them.
 */
export interface CreateIndependentAccessCodeRequest {
  firstName: string;
  lastName: string;
  mode: OnDemandMode;
  documentType: IdentityDocumentType;
  documentNumber: string;
}

export interface IndependentAccessCode extends AccessCode {
  mode: OnDemandMode;
}

export interface CreatedIndependentAccessCode extends IndependentAccessCode {
  /** Shown once. */
  code: string;
}

/** The code as typed (spaces and dashes ignored, any case), or null if it cannot be one. */
export function normalizeAccessCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== ACCESS_CODE_LENGTH) return null;
  return [...code].every((c) => ACCESS_CODE_ALPHABET.includes(c)) ? code : null;
}

/** `K7QM4XP2` → `K7QM-4XP2`. */
export function formatAccessCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
