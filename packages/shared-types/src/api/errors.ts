import { SHARED_MESSAGES } from '../i18n/shared-messages.js';

/**
 * Stable, machine-readable error codes. Clients branch on `code`, never on `message`.
 * Add new codes freely; renaming or removing one is a breaking change.
 */
export const API_ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_FAILED',
  'UNAUTHORIZED',
  'INVALID_CREDENTIALS',
  'SESSION_EXPIRED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/**
 * Why a request was refused, when the code alone (usually `CONFLICT`) does not say what to do.
 * Optional and additive: clients that only look at `code` keep working. Stable like the codes;
 * clients show `API_ERROR_REASON_MESSAGES` instead of matching the English `message`.
 */
export const API_ERROR_REASONS = [
  // Accounts
  'EMAIL_TAKEN',
  'CONTACT_TAKEN',
  'WRONG_PASSWORD',
  'RELOAD_AND_RETRY',
  'ACCOUNT_HAS_TRIPS',
  'ACCOUNT_HAS_REFUNDS',
  'ACCOUNT_OWNS_ORGANIZATION',
  // Bookings and payments
  'SEAT_TAKEN',
  'TRIP_ALREADY_CLOSED',
  'FIELD_DEVICE_ALREADY_DECIDED',
  'TRIP_NOT_DEPARTED',
  'TOO_MANY_HOLDS',
  'DEPARTURES_EXIST',
  'TOO_MANY_ALERTS',
  'DEPARTURE_NOT_BOOKABLE',
  'DEPARTURE_NOT_CONFIRMED',
  'DEPARTURE_ASSIGNMENT_REQUIRED',
  'BOOKING_NOT_AWAITING_PAYMENT',
  'PAYMENT_METHOD_UNAVAILABLE',
  'PAYMENT_UNDER_REVIEW',
  'OPERATION_NUMBER_USED',
  'CASH_RESERVATION_LIMIT',
  'CASH_SALE_IDEMPOTENCY_CONFLICT',
  'CASH_RESERVATION_BLOCKED',
  'CASH_RESERVATION_TOO_LATE',
  'CANNOT_VERIFY_OWN_PAYMENT',
  'PAYMENT_NOT_REPORTABLE',
  'PAYMENT_NOT_REPORTED',
  // Organizations, invitations and applications (KYC)
  'RIF_TAKEN',
  'ALREADY_MEMBER',
  'LAST_OWNER',
  'INVITATION_PENDING',
  'ORGANIZATION_WRONG_STATUS',
  'ORGANIZATION_DOCUMENTS_INCOMPLETE',
  'ORGANIZATION_NOT_APPROVED',
  'ORGANIZATION_NOT_ACTIVE',
  'MANAGE_ADMINS_OWNER_ONLY',
  'ORGANIZATION_TYPE_NOT_ALLOWED',
  'TRANSPORT_MODE_NOT_ALLOWED',
  'RIVER_TRANSPORT_DISABLED',
  'SERVICE_NOT_ALLOWED',
  'MOTORCYCLE_ONE_PASSENGER',
  // Trip packs
  'TRIP_PACK_NOT_FOR_SALE',
  'TRIP_PACK_UNPAID_LIMIT',
  'TRIP_PACK_NOT_AWAITING_PAYMENT',
  'TRIP_PACK_NOT_VALID_HERE',
  'TRIP_PACK_EXHAUSTED',
  'TRIP_PACK_TOO_MANY_BOOKINGS',
  'TRIP_PACK_ONE_PER_DEPARTURE',
  'STOPS_OUTSIDE_ZONE',
  'APPLICATION_OPEN',
  'APPLICATION_DUPLICATE',
  'APPLICATION_COOLDOWN',
  'APPLICATION_LIMIT',
  'ACCESS_CODE_PENDING',
  'APPLICATION_UNDER_REVIEW',
  'DOCUMENT_EXCEPTION_NOT_ALLOWED',
  'DOCUMENT_EXCEPTION_TOO_LONG',
  'DOCUMENT_EXCEPTION_EXISTS',
  'DOCUMENT_EXCEPTION_UNNEEDED',
  'APPLICATION_WRONG_STATUS',
  // Network
  'STOP_NAME_TAKEN',
  'ZONE_NAME_TAKEN',
  'ZONE_NOT_ACTIVE',
  'SERVICE_SUSPENDED',
  'PROBLEM_ALREADY_REPORTED',
  'PROBLEM_TOO_EARLY',
  'PROBLEM_WINDOW_CLOSED',
  'ACCESS_CODE_NOT_FOR_DRIVER',
  'LIVE_MAP_OFF',
  'ROUTE_PUBLISHED',
  'ROUTE_WRONG_STATUS',
  'ROUTE_NEEDS_SCHEDULE',
  'ROUTE_NEEDS_FARE',
  'TOO_MANY_SCHEDULES',
  'SCHEDULE_HAS_BOOKINGS',
  'CLOSURE_HAS_BOOKINGS',
  'CLOSURE_EXISTS',
  'LAYOUT_IN_USE',
  // Vehicles and dispatch
  'VEHICLE_INSURANCE_EXPIRED',
  'VEHICLE_INSURANCE_MISSING',
  'VEHICLE_PLATE_TAKEN',
  'VEHICLE_INACTIVE',
  'VEHICLE_UNAVAILABLE',
  'VEHICLE_CAPACITY_MISSING',
  'VEHICLE_CAPACITY_EXCEEDED',
  'VEHICLE_LIFE_JACKETS_MISSING',
  'VEHICLE_BOAT_PAPERS_MISSING',
  'VEHICLE_BOAT_PAPERS_EXPIRED',
  'VEHICLE_BOAT_ONLY',
  'VEHICLE_LAYOUT_MISMATCH',
  'VEHICLE_MODE_MISMATCH',
  'VEHICLE_BUSY',
  'VEHICLE_NOT_YOURS',
  'DEPARTURE_ALREADY_TAKEN',
  'DEPARTURE_NOT_OPEN',
  'NO_VEHICLE_FOR_ROUTE',
  'DRIVER_OFFLINE',
  'DRIVER_DOCUMENTS_EXPIRED',
  'DRIVER_SUSPENDED',
  'DRIVER_DEBT_LIMIT',
  'PAYOUT_NOT_PENDING',
  'SCHEDULED_SETTING_CLOSED',
  'DEBT_REPORT_PENDING',
  'DEBT_REPORT_NOT_WAITING',
  'DRIVER_NO_LINE',
  'INDEPENDENT_NEEDS_VEHICLE',
  'INDEPENDENTS_NOT_AVAILABLE',
  'INDEPENDENT_LINE_EXISTS',
  'DRIVER_BUSY',
  'TRIP_CANCELLED',
  // Taxis
  'TAXI_TERMINAL_NOT_SERVED',
  'TAXI_RIDE_OPEN',
  'TAXI_RIDE_TAKEN',
  'TAXI_RIDE_NOT_CANCELLABLE',
  'TAXI_RIDE_NOT_RELEASABLE',
  'DRIVER_RELEASE_COOLDOWN',
  'TAXI_NO_SHOW_TOO_EARLY',
  'TAXI_RIDE_WRONG_STEP',
  'TAXI_PICKUP_CODE_WRONG',
  'TAXI_PICKUP_CODE_LOCKED',
  'TAXI_LINE_INACTIVE',
  'NOT_A_TAXI_LINE',
  'TAXI_STRETCH_NOT_SERVED',
  'TAXI_NO_FARE',
  // Settlements and refunds
  'PAYOUT_EXCEEDS_BALANCE',
  'COLLECTION_EXCEEDS_DEBT',
  'PAYOUT_ALREADY_VOIDED',
  'RATE_CHANGE_TOO_BIG',
  'PAYOUT_CANNOT_APPROVE_OWN',
  'PAYOUT_APPROVAL_NOT_NEEDED',
  'PAYOUT_ALREADY_APPROVED',
  'PAYOUT_VOID_PENDING',
  'PAYOUT_NO_VOID_REQUEST',
  'PAYMENT_NOT_REFUND_DUE',
  'BOOKING_NOT_CANCELLABLE',
  // Sharing a ticket (ADR-168)
  'BOOKING_NOT_CONFIRMED',
  'BOOKING_SHARING_CLOSED',
  'TICKET_EMAIL_LIMIT',
  'EMAIL_UNAVAILABLE',
  // Trips
  'TRIP_TOO_EARLY',
  'TRIP_WRONG_STEP',
  // Fiscal (ADR-031)
  'FISCAL_SETTINGS_INCOMPLETE',
  'BCV_RATE_MISSING',
  'INVOICE_NOT_DRAFT',
  'INVOICE_ALREADY_VOIDED',
  'INVOICE_RELATED_NOT_ISSUED',
  'INVOICE_NUMBER_TAKEN',
  'PURCHASE_TAKEN',
  'INVOICE_ALREADY_ISSUED',
  // Driver levels (ADR-075)
  'DRIVER_LEVELS_INVALID',
  // Reviews (ADR-073)
  'REVIEW_NOT_ALLOWED',
  'REVIEW_ALREADY_SENT',
  'REVIEW_WINDOW_CLOSED',
  'ROAD_REPORT_DAILY_LIMIT',
  'ROAD_REPORT_NOT_ELIGIBLE',
  'ROAD_REPORT_ROUTE_NOT_TRAVELLED',
  'ROAD_REPORT_CONFIRM_NOT_ELIGIBLE',
  'ROAD_REPORT_CLOSED',
  // Collecting with the organization's own accounts (ADR-192)
  'COLLECTION_ALREADY_OWN',
  'COLLECTION_REQUEST_PENDING',
  'COLLECTION_REQUEST_NEEDS_ACCOUNT',
  'COLLECTION_REQUEST_DECIDED',
  // Blocked accounts (ADR-078)
  'ACCOUNT_BLOCKED',
  'TELEGRAM_DISABLED',
  'TERMINAL_LINK_EXISTS',
  'TERMINAL_LINK_NOT_PENDING',
  'NOT_A_TERMINAL',
  'VEHICLE_STICKER_REVOKED',
  'INSPECTION_NEEDS_DETAIL',
  'INSPECTION_PHOTO_LIMIT',
  'INSPECTION_PHOTO_CLOSED',
  'REFERRALS_DISABLED',
  'REFERRAL_CODE_UNKNOWN',
  'REFERRAL_OWN_CODE',
  'REFERRAL_ALREADY_APPLIED',
  'REFERRAL_NOT_NEW',
  'INCIDENT_ALREADY_REVIEWED',
  'IDENTITY_NOT_APPROVED_FOR_CREDENTIAL',
  'ACCOUNT_NOT_BLOCKABLE',
  'ACCOUNT_NOT_EDITABLE',
  'PLATFORM_ROLE_LOCKED',
  'ACCOUNT_CONTACT_REQUIRED',
  'PLATFORM_ROLE_NOT_ASSIGNABLE',
  // Guests (ADR-034)
  'ACCOUNT_REQUIRED',
  'NOT_A_GUEST',
] as const;

export type ApiErrorReason = (typeof API_ERROR_REASONS)[number];

/** What to tell the user for each reason, in Spanish (other languages: `sharedMessages`). */
export const API_ERROR_REASON_MESSAGES: Record<ApiErrorReason, string> = SHARED_MESSAGES.es.reasons;

/** One problem with a specific input field. */
export interface ApiFieldError {
  /** Dotted path to the offending field, e.g. `passenger.documentNumber`. */
  field: string;
  message: string;
}

/** Body returned by every non-2xx API response. */
export interface ApiErrorResponse {
  error: {
    code: ApiErrorCode;
    /** Set when the code alone does not say what went wrong (see `API_ERROR_REASONS`). */
    reason?: ApiErrorReason;
    /** Human-readable summary, safe to show to end users. Never contains secrets or PII. */
    message: string;
    details?: ApiFieldError[];
    /** Correlates the response with server logs. Include it in support requests. */
    requestId?: string;
    /** ISO-8601 timestamp. */
    timestamp: string;
  };
}

export function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = (value as { error: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    (API_ERROR_CODES as readonly string[]).includes((error as { code: string }).code) &&
    typeof (error as { message?: unknown }).message === 'string'
  );
}
