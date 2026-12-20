import type { OrganizationRole, OrganizationType, PlatformRole } from './organizations.js';

/**
 * Blocking accounts (ADR-078): staff find an account and block it with a reason when it abuses the
 * service (false ride requests, insults). A blocked account cannot sign in, ask for rides or buy.
 */

export const BLOCK_REASON_MIN = 5;
export const BLOCK_REASON_MAX = 300;

/** `GET /api/v1/admin/accounts?q=`: one account, as support needs to see it. */
export interface AdminAccount {
  userId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  /** A guest of the passenger app or of WhatsApp: no e-mail and no password (ADR-034). */
  guest: boolean;
  /** Platform staff are never blocked from here. */
  staff: boolean;
  /** Platform staff role (ADR-147); null for everyone else. */
  platformRole: PlatformRole | null;
  status: 'active' | 'suspended' | 'deleted';
  createdAt: string;
  blockedAt: string | null;
  blockedReason: string | null;
  /** Taxi and moto rides asked for: all, and those nobody took (they expired). */
  rides: { total: number; unanswered: number };
}

/** `POST /api/v1/admin/accounts/:userId/block` */
/**
 * `GET /api/v1/admin/accounts/:userId` — one account with where it belongs (ADR-147): the
 * organizations it is a member of and its role in each, plus how many bookings it made.
 */
export interface AdminAccountDetail extends AdminAccount {
  /** Signed in with a company access code (no e-mail, phone or password). */
  codeOnly: boolean;
  identityVerified: boolean;
  memberships: { organization: { id: string; name: string }; role: OrganizationRole }[];
  bookings: number;
}

/** `PUT /api/v1/admin/accounts/:userId/platform-role` — null takes the role away. */
export interface SetPlatformRoleRequest {
  role: PlatformRole | null;
}

export interface BlockAccountRequest {
  reason: string;
}

/** `GET /api/v1/admin/accounts/list` — the account list with filters and pages (ADR-152). */
export const ACCOUNT_STATUS_FILTERS = ['active', 'suspended', 'deleted'] as const;
export const ACCOUNT_LIST_PAGE_SIZE = 25;
/** A row of the account list: the account and the organizations it belongs to. */
export interface AdminAccountListItem extends AdminAccount {
  memberships: { organization: { id: string; name: string }; role: OrganizationRole }[];
}

/** `GET /api/v1/admin/accounts/organizations`: organizations to filter the account list by. */
export interface AccountOrganizationOption {
  id: string;
  name: string;
  type: OrganizationType;
}

export interface AdminAccountPage {
  items: AdminAccountListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * `POST /api/v1/admin/accounts` — staff create an account (ADR-152). At least an e-mail or a
 * phone; without a password the person signs in with a code sent to that contact.
 */
export interface CreateAccountRequest {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  password?: string | null;
}

/** `PATCH /api/v1/admin/accounts/:userId` — a changed contact is no longer verified. */
export interface UpdateAccountRequest {
  firstName?: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
}

/**
 * A taxi or moto of an active line that cannot take rides: no RCV policy on record, or it expired
 * (ADR-072). `GET /api/v1/admin/vehicles/rcv-gaps`.
 */
export interface RcvGap {
  organization: { id: string; name: string; phone: string | null; operatedByPlatform: boolean };
  vehicle: { id: string; plate: string; label: string | null };
  status: 'missing' | 'expired';
  /** Last valid day of the expired policy. */
  expiredOn: string | null;
}

/**
 * A finished terminal ride whose fare is far below what that terminal usually costs. The driver
 * quotes the fare of terminal rides and collects it in cash, so quoting less is a way to pay less
 * commission (ADR-079). `GET /api/v1/admin/taxi/low-fares`.
 */
export const LOW_FARE_WINDOW_DAYS = 30; // default; configurable (ADR-080)
/** Flagged below this share of the terminal's median fare, in the same currency (default). */
export const LOW_FARE_RATIO = 0.5;
/** A terminal needs at least this many finished rides in the window to have a median. */
export const LOW_FARE_MIN_RIDES = 5;

/** The detector's thresholds, editable by finance (ADR-080). `GET|PUT /admin/taxi/low-fares/settings`. */
export interface LowFareSettings {
  /** Flagged below this percentage of the terminal's median fare. */
  ratioPercent: number;
  minRides: number;
  windowDays: number;
}
export const DEFAULT_LOW_FARE_SETTINGS: LowFareSettings = {
  ratioPercent: LOW_FARE_RATIO * 100,
  minRides: LOW_FARE_MIN_RIDES,
  windowDays: LOW_FARE_WINDOW_DAYS,
};
export const LOW_FARE_LIMITS = {
  ratioPercent: { min: 10, max: 90 },
  minRides: { min: 3, max: 50 },
  windowDays: { min: 7, max: 90 },
} as const;

export interface LowFareRide {
  rideId: string;
  completedAt: string;
  terminal: string | null;
  line: string | null;
  driver: { userId: string; name: string | null };
  fare: { amount: string; currency: string };
  /** What the terminal's finished rides usually cost in that currency, and how many there were. */
  median: { amount: string; rides: number };
  /** Flagged rides of this driver in the window: repeated ones are the signal. */
  driverFlagged: number;
}

/**
 * Many guests created from one IP address in a day (ADR-082): a warning for staff, never a block,
 * because mobile networks put many real people behind one address. `GET /admin/accounts/bursts`.
 */
export const GUEST_BURST_THRESHOLD = 30;
export const GUEST_BURST_HOURS = 24;
export interface GuestBurst {
  ip: string;
  guests: number;
  firstAt: string;
  lastAt: string;
  /** The newest guests, to look up in the accounts search. */
  recentGuestIds: string[];
}
