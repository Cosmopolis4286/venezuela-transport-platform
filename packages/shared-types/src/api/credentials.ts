import type { OrganizationRole } from './organizations.js';

/**
 * Staff credentials (ADR-087): a QR a member of an organization shows to prove who they are and
 * that they still work there. The code only holds a random, revocable token: no name, ID number,
 * licence or phone, and no permission. Scanning it never grants anything; it only tells the reader
 * the current state, which the server checks again each time. It is a different family from the
 * ticket QR (`VTP1.`), with its own prefix and its own endpoint.
 */
export const STAFF_QR_PREFIX = 'VTPS1.';
/** Days a credential lasts before the member renews it. */
export const STAFF_CREDENTIAL_DAYS = 180;

const STAFF_TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

/** The token in a staff QR (`VTPS1.<token>`), or null when it is not one of ours. */
export function staffTokenFromQr(payload: string): string | null {
  const value = payload.trim();
  const token = value.startsWith(STAFF_QR_PREFIX) ? value.slice(STAFF_QR_PREFIX.length) : '';
  return STAFF_TOKEN.test(token) ? token : null;
}

export const STAFF_CREDENTIAL_STATUSES = ['active', 'revoked'] as const;
export type StaffCredentialStatus = (typeof STAFF_CREDENTIAL_STATUSES)[number];

/** A credential as its owner and the organization's managers see it (never the token). */
export interface StaffCredential {
  id: string;
  organizationId: string;
  organizationName: string;
  role: OrganizationRole;
  status: StaffCredentialStatus;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

/** Returned once when issuing: the phone keeps `qr` (the server only keeps its hash). */
export interface IssuedStaffCredential {
  credential: StaffCredential;
  qr: string;
}

export interface IssueStaffCredentialRequest {
  organizationId: string;
}

export interface RevokeStaffCredentialRequest {
  reason?: string;
}

export interface VerifyStaffCredentialRequest {
  qr: string;
}

export const STAFF_CREDENTIAL_RESULTS = [
  'valid',
  'expired',
  'revoked',
  /** The membership ended, the organization is not active, or the identity check lapsed. */
  'inactive',
] as const;
export type StaffCredentialResult = (typeof STAFF_CREDENTIAL_RESULTS)[number];

/** What the reader sees. Identity for comparing with the person, no document numbers. */
export interface StaffCredentialVerification {
  result: StaffCredentialResult;
  fullName: string;
  role: OrganizationRole;
  organizationName: string;
  /** The person has an approved photo to compare with (ADR-053). */
  hasApprovedPhoto: boolean;
  issuedAt: string;
  expiresAt: string;
}
