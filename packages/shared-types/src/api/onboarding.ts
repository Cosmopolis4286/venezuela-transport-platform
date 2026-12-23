import type { OrganizationType } from './organizations.js';
import type { OnDemandMode } from './taxi.js';

/** Documents a provider may be asked for during KYC. */
export const DOCUMENT_KINDS = [
  'identity_document',
  'driver_license',
  'medical_certificate',
  'vehicle_registration',
  'liability_insurance',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  identity_document: 'Documento de identidad (cédula o pasaporte)',
  driver_license: 'Licencia de conducir',
  medical_certificate: 'Certificado médico',
  vehicle_registration: 'Carnet de circulación del vehículo',
  liability_insurance: 'Póliza de responsabilidad civil (RCV)',
};

/** Roles a person can apply for. Owners and admins come from registering an organization. */
export const APPLICATION_ROLES = ['driver', 'dispatcher', 'ticket_agent', 'inspector'] as const;
export type ApplicationRole = (typeof APPLICATION_ROLES)[number];

export const IDENTITY_DOCUMENT_TYPES = ['V', 'E', 'P'] as const;
/** `V` venezolano, `E` extranjero (cédula), `P` pasaporte. */
export type IdentityDocumentType = (typeof IDENTITY_DOCUMENT_TYPES)[number];

/**
 * `draft` → editable by the applicant. `submitted` → waiting for a platform reviewer.
 * `changes_requested` → editable again, see review notes. `approved` / `rejected` are final.
 */
/** After a rejection, the same person waits this many days to apply again (ADR-065)... */
export const APPLICATION_RETRY_DAYS = 7;
/** ...and after this many rejections only support can reopen the door. */
export const APPLICATION_MAX_REJECTIONS = 3;

export const APPLICATION_STATUSES = [
  'draft',
  'submitted',
  'changes_requested',
  'approved',
  'rejected',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: 'Borrador',
  submitted: 'Enviada',
  changes_requested: 'Requiere cambios',
  approved: 'Aprobada',
  rejected: 'Rechazada',
};

export type DocumentReviewStatus = 'pending' | 'accepted' | 'rejected';

export const DOCUMENT_REVIEW_STATUS_LABELS: Record<DocumentReviewStatus, string> = {
  pending: 'En revisión',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
};
/** The target organization's answer once the platform has approved the application. */
export type OrganizationDecision = 'pending' | 'accepted' | 'declined';

/** Documents required to submit: drivers need licence and medical certificate; own vehicles add registration and insurance. */
export function requiredDocuments(role: ApplicationRole, providesVehicle: boolean): DocumentKind[] {
  const kinds: DocumentKind[] = ['identity_document'];
  if (role === 'driver') {
    kinds.push('driver_license', 'medical_certificate');
    if (providesVehicle) kinds.push('vehicle_registration', 'liability_insurance');
  }
  return kinds;
}

/**
 * Documents an approved driver renews when they expire (ADR-042). The licence and the medical
 * certificate are needed to drive: with either expired, the driver cannot go online.
 */
export const RENEWABLE_DOCUMENT_KINDS = [
  'driver_license',
  'medical_certificate',
  'liability_insurance',
] as const satisfies readonly DocumentKind[];
export type RenewableDocumentKind = (typeof RENEWABLE_DOCUMENT_KINDS)[number];
export const DRIVING_DOCUMENT_KINDS = [
  'driver_license',
  'medical_certificate',
] as const satisfies readonly DocumentKind[];
/** Days before a document expires when its holder is reminded to renew it (and again on expiry). */
export const DOCUMENT_EXPIRY_NOTICE_DAYS = 30;

export function isRenewableDocument(kind: DocumentKind): kind is RenewableDocumentKind {
  return (RENEWABLE_DOCUMENT_KINDS as readonly DocumentKind[]).includes(kind);
}

/**
 * Strips separators: `V-12.345.678` → `12345678`; passports are upper-cased. Null if it cannot be
 * a real number of that type. The API and the apps apply the same rule.
 */
export function normalizeDocumentNumber(type: IdentityDocumentType, input: string): string | null {
  const value = input.toUpperCase().replace(/[\s.-]/g, '');
  if (type === 'P') return /^[A-Z0-9]{6,12}$/.test(value) ? value : null;
  const digits = value.replace(/^[VE]/, '');
  return /^\d{6,9}$/.test(digits) ? digits : null;
}

/** Whole years between an ISO date (YYYY-MM-DD) and `today`. */
export function ageOn(birthDate: string, today = new Date()): number {
  const [year, month, day] = birthDate.split('-').map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - year;
  const beforeBirthday =
    today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** Applicants must be adults, and a birth date older than this is a typo. */
export const APPLICANT_MIN_AGE = 18;
export const APPLICANT_MAX_AGE = 100;

/**
 * Signals the platform computes for the reviewer (not a verdict: a person decides). Only the
 * reviewer routes fill them; the applicant always gets an empty list.
 */
export const REVIEW_SIGNAL_CODES = [
  'file_reused_in_application',
  'file_seen_in_other_application',
  'document_expires_soon',
  'previous_rejections',
  'contact_unverified',
] as const;
export type ReviewSignalCode = (typeof REVIEW_SIGNAL_CODES)[number];

export interface ReviewSignal {
  code: ReviewSignalCode;
  /** `warning`: look at it before accepting. `info`: context only. */
  severity: 'warning' | 'info';
  /** Documents the signal is about, when it is about some. */
  kinds?: DocumentKind[];
  /** How many, for `previous_rejections`. */
  count?: number;
}

/** A document whose expiry is this close is flagged to the reviewer. */
export const REVIEW_EXPIRY_WARNING_DAYS = 90;

export const REVIEW_SIGNAL_LABELS: Record<ReviewSignalCode, string> = {
  file_reused_in_application:
    'El mismo archivo se subió como más de un documento. Confirma que cada uno es el correcto.',
  file_seen_in_other_application:
    'Este archivo idéntico aparece en otra solicitud. Puede ser un error o un intento de repetir una cuenta.',
  document_expires_soon: 'Vence en menos de 90 días: pedirá renovarlo muy pronto.',
  previous_rejections: 'La persona tiene solicitudes rechazadas antes.',
  contact_unverified: 'Ni el correo ni el teléfono de la cuenta están verificados.',
};

/** Accepted upload formats (checked by content, not by file name). */
export const DOCUMENT_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export type DocumentContentType = (typeof DOCUMENT_CONTENT_TYPES)[number];

export interface Vehicle {
  /** Normalized, e.g. `AB123CD`. */
  plate: string;
  make: string;
  model: string;
  year: number;
  color: string;
}

export interface ApplicationDocument {
  id: string;
  kind: DocumentKind;
  fileName: string;
  contentType: DocumentContentType;
  sizeBytes: number;
  /** ISO date (YYYY-MM-DD) when the document expires, if it does. */
  expiresOn: string | null;
  status: DocumentReviewStatus;
  rejectionReason: string | null;
  uploadedAt: string;
}

/**
 * A new copy of an approved driver's document (ADR-042), uploaded before or after it expires. It
 * replaces the current one only when platform staff accept it.
 */
export interface DocumentRenewal {
  id: string;
  kind: RenewableDocumentKind;
  fileName: string;
  contentType: DocumentContentType;
  sizeBytes: number;
  /** ISO date (YYYY-MM-DD) of the new copy. */
  expiresOn: string;
  status: DocumentReviewStatus;
  rejectionReason: string | null;
  uploadedAt: string;
  reviewedAt: string | null;
}

/** `GET /api/v1/admin/document-renewals`: a pending renewal, with whose and until when. */
export interface DocumentRenewalForReview extends DocumentRenewal {
  applicationId: string;
  firstName: string;
  lastName: string;
  /** Expiry of the copy it replaces. */
  currentExpiresOn: string | null;
}

/** `POST /api/v1/admin/document-renewals/:renewalId/review` */
export interface ReviewDocumentRenewalRequest {
  decision: 'accept' | 'reject';
  /** Required to reject; shown to the driver. */
  reason?: string;
}

export interface ProviderApplication {
  id: string;
  userId: string;
  status: ApplicationStatus;
  desiredRole: ApplicationRole;
  /** The platform's line the driver joins when approved (ADR-039); never shown to them. */
  organization: { id: string; type: OrganizationType; legalName: string } | null;
  /** Car (taxi) or motorcycle (mototaxi); null for applications made before ADR-039. */
  mode: OnDemandMode | null;
  organizationDecision: OrganizationDecision | null;
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  /** ISO date (YYYY-MM-DD). */
  birthDate: string;
  state: string | null;
  city: string | null;
  providesVehicle: boolean;
  vehicle: Vehicle | null;
  documents: ApplicationDocument[];
  /** Kinds still missing before the application can be submitted. */
  missingDocuments: DocumentKind[];
  /**
   * Approved applications: documents that expire within `DOCUMENT_EXPIRY_NOTICE_DAYS` or already
   * expired, to renew (ADR-042).
   */
  expiring: { kind: RenewableDocumentKind; expiresOn: string; expired: boolean }[];
  /** The latest renewal of each kind: pending, or the last rejected one. */
  renewals: DocumentRenewal[];
  /** Temporary exceptions to a required document (ADR-072). */
  exceptions: DocumentException[];
  /** Computed for the reviewer's detail view only (empty everywhere else). */
  reviewSignals: ReviewSignal[];
  reviewNotes: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/**
 * `POST /api/v1/me/application` and `PATCH`: an **independent driver** asks to drive with the
 * platform (ADR-039), with their own car (taxi) or motorcycle (mototaxi). Staff of a company or
 * line never apply: the company invites them.
 */
export interface ApplicationInput {
  /** What they drive: picks the platform's line for that vehicle, unseen by the driver. */
  mode: OnDemandMode;
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  birthDate: string;
  state?: string;
  city?: string;
  vehicle: Vehicle;
}

/** `POST /api/v1/admin/applications/:applicationId/review` */
export interface ReviewApplicationRequest {
  decision: 'approve' | 'reject' | 'request_changes';
  /** Required unless approving; shown to the applicant. */
  notes?: string;
  /** Per-document verdicts; documents not listed keep their status. */
  documents?: { documentId: string; status: 'accepted' | 'rejected'; reason?: string }[];
}

// --- Temporary exceptions to a required document (ADR-072) ------------------------------------

/**
 * Documents the platform may waive for a limited time. Never the identity document or the
 * driver's licence: without them the person cannot be identified or drive legally.
 */
export const EXCEPTIONABLE_DOCUMENT_KINDS = [
  'medical_certificate',
  'vehicle_registration',
  'liability_insurance',
] as const satisfies readonly DocumentKind[];
export type ExceptionableDocumentKind = (typeof EXCEPTIONABLE_DOCUMENT_KINDS)[number];

export function isExceptionableDocument(kind: string): kind is ExceptionableDocumentKind {
  return (EXCEPTIONABLE_DOCUMENT_KINDS as readonly string[]).includes(kind);
}

/** The longest an exception can ever last, whatever the rule says. */
export const DOCUMENT_EXCEPTION_CEILING_DAYS = 90;
export const DOCUMENT_EXCEPTION_REASON_MIN = 10;
export const DOCUMENT_EXCEPTION_REASON_MAX = 500;

/** A document kind the platform allows to be waived, and for how many days at most. */
export interface DocumentExceptionRule {
  kind: ExceptionableDocumentKind;
  maxDays: number;
}

/** `PUT /api/v1/admin/document-exception-rules`: replaces the rules; none = no exceptions. */
export interface SetDocumentExceptionRulesRequest {
  rules: DocumentExceptionRule[];
}

/**
 * - `pending`: granted, waiting for the driver to confirm they read the conditions.
 * - `active`: confirmed and not expired; the document is not required meanwhile.
 * - `expired`: the term ended and the document was not uploaded: the driver cannot take rides.
 * - `revoked`: staff cancelled it.
 * - `resolved`: the document was uploaded after all.
 */
export type DocumentExceptionState = 'pending' | 'active' | 'expired' | 'revoked' | 'resolved';

export interface DocumentException {
  id: string;
  kind: ExceptionableDocumentKind;
  reason: string;
  /** ISO date (YYYY-MM-DD): the last day without the document. */
  expiresOn: string;
  state: DocumentExceptionState;
  grantedAt: string;
  acknowledgedAt: string | null;
  revokedAt: string | null;
}

/** `POST /api/v1/admin/applications/:applicationId/exceptions` */
export interface GrantDocumentExceptionRequest {
  kind: ExceptionableDocumentKind;
  /** From 1 to the rule's `maxDays`. */
  days: number;
  reason: string;
}
