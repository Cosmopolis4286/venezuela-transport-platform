import type { VehicleDocumentKind } from './fleet.js';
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
  /** Read by a terminal for another organization's person (ADR-090). */
  crossOrganization: boolean;
  /** The person has an approved photo to compare with (ADR-053). */
  hasApprovedPhoto: boolean;
  issuedAt: string;
  expiresAt: string;
}

// --- Vehicles (ADR-088) -----------------------------------------------------------------------

/**
 * Vehicle QR: a sticker with a random, revocable token that identifies a registered unit. It is
 * public by nature (it is stuck on the vehicle), so it holds no plate, owner or document, and
 * scanning it grants nothing: the reader only sees the current state from the server.
 */
export const VEHICLE_QR_PREFIX = 'VTPV1.';

const VEHICLE_TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

/** The token in a vehicle QR (`VTPV1.<token>`), or null when it is not one of ours. */
export function vehicleTokenFromQr(payload: string): string | null {
  const value = payload.trim();
  const token = value.startsWith(VEHICLE_QR_PREFIX) ? value.slice(VEHICLE_QR_PREFIX.length) : '';
  return VEHICLE_TOKEN.test(token) ? token : null;
}

/** The sticker of a vehicle, for those who manage the fleet (`fleet.manage`) to print. */
export interface VehicleQr {
  vehicleId: string;
  plate: string;
  qr: string;
  issuedAt: string;
}

export interface VerifyVehicleRequest {
  qr: string;
}

export const VEHICLE_QR_RESULTS = [
  'valid',
  /** One of its papers is expired. */
  'documents_expired',
  /** The vehicle was deactivated or the organization is not active. */
  'inactive',
  /** A newer sticker replaced this one. */
  'revoked',
] as const;
export type VehicleQrResult = (typeof VEHICLE_QR_RESULTS)[number];

export interface VehicleQrDocument {
  kind: VehicleDocumentKind;
  /** Last valid day. The number of the paper is never shown. */
  expiresOn: string;
  status: 'valid' | 'expiring' | 'expired';
}

/** A trip around now that has this vehicle assigned. */
export interface VehicleQrAssignment {
  routeName: string;
  departsAt: string;
  status: string;
  driverName: string | null;
}

export interface VehicleVerification {
  result: VehicleQrResult;
  plate: string;
  label: string | null;
  organizationName: string;
  /** Read by a terminal for another organization's vehicle (ADR-090). */
  crossOrganization: boolean;
  documents: VehicleQrDocument[];
  assignments: VehicleQrAssignment[];
  /** The most recent inspection, if any (ADR-089). */
  /** `photoIds` are empty for readers outside the owning organization (they cannot open them). */
  lastInspection: Pick<
    VehicleInspection,
    'id' | 'outcome' | 'problems' | 'createdAt' | 'photoIds'
  > | null;
}

// --- Vehicle inspections (ADR-089) ------------------------------------------------------------

export const INSPECTION_OUTCOMES = ['passed', 'observations', 'failed'] as const;
export type InspectionOutcome = (typeof INSPECTION_OUTCOMES)[number];

export const INSPECTION_OUTCOME_LABELS: Record<InspectionOutcome, string> = {
  passed: 'Sin novedad',
  observations: 'Con observaciones',
  failed: 'No apto',
};

/** What an inspector looks at; only the ones with a problem are recorded. */
export const INSPECTION_ITEMS = [
  'tires',
  'lights',
  'brakes',
  'seatbelts',
  'safety_equipment',
  'cleanliness',
  'documents',
  'other',
] as const;
export type InspectionItem = (typeof INSPECTION_ITEMS)[number];

export const INSPECTION_ITEM_LABELS: Record<InspectionItem, string> = {
  tires: 'Cauchos',
  lights: 'Luces',
  brakes: 'Frenos',
  seatbelts: 'Cinturones',
  safety_equipment: 'Extintor y triángulo',
  cleanliness: 'Limpieza',
  documents: 'Papeles a bordo',
  other: 'Otro',
};

/** `POST /organizations/:id/credentials/vehicles/inspections`: the sticker proves the inspector saw it. */
export interface RecordInspectionRequest {
  qr: string;
  outcome: InspectionOutcome;
  /** Items with a problem; `observations` and `failed` need at least one or a note. */
  problems?: InspectionItem[];
  notes?: string;
}

/** Photos of an inspection (ADR-104): sent right after recording it, by the same inspector. */
export const INSPECTION_MAX_PHOTOS = 4;
/** Minutes after recording during which the inspector can still add photos (a log is not edited later). */
export const INSPECTION_PHOTO_WINDOW_MINUTES = 30;

export interface VehicleInspection {
  id: string;
  vehicleId: string;
  outcome: InspectionOutcome;
  problems: InspectionItem[];
  notes: string | null;
  inspectorName: string | null;
  /** Ids of its photos, in the order they were sent (the image: `…/inspections/:id/photos/:photoId`). */
  photoIds: string[];
  createdAt: string;
}
