/**
 * Levels for the independent drivers who work directly with the platform (ADR-075). The
 * administrator defines the ladder (names, requirements, what each level is for); the platform
 * places each driver on the highest level whose requirements they meet, from their completed
 * trips, time on the platform and passengers' ratings. Later, rewards and financing can hang from
 * these levels without changing how they are earned.
 */

/** Most levels a ladder can have, and the longest name. */
export const MAX_DRIVER_LEVELS = 8;
export const DRIVER_LEVEL_NAME_MAX = 40;
export const DRIVER_LEVEL_BENEFITS_MAX = 300;

/** Most points of commission a level can take off the independent drivers' commission (ADR-308). */
export const MAX_LEVEL_COMMISSION_DISCOUNT = 20;
/** How many past level changes the driver sees. */
export const DRIVER_LEVEL_HISTORY_LIMIT = 10;

/** Days of grace before owing the platform counts as being late (default and ceiling). */
export const DEFAULT_PAYMENT_GRACE_DAYS = 2;
export const MAX_PAYMENT_GRACE_DAYS = 30;

export interface DriverLevelRequirements {
  /** Trips finished on the platform's line (taxi and moto rides, and departures driven). */
  minTrips: number;
  /** Whole months since the driver joined the platform's line. */
  minMonths: number;
  /** Average of the driver's latest ratings; null: no rating required. */
  minRating: number | null;
  /** How many ratings the average needs before it counts (at least 1 when `minRating` is set). */
  minRatedTrips: number;
}

/** A level as the administrator edits it; the list order is the rank, lowest first. */
export interface DriverLevelConfig extends DriverLevelRequirements {
  id: string;
  name: string;
  /** What the level is for (a badge, priority, a future reward…), in the administrator's words. */
  benefits: string | null;
  /**
   * Points taken off the independent drivers' commission for the drivers on this level, e.g.
   * `"2.00"` with a 10 % commission charges 8 % (never below 0). `"0.00"`: no discount (ADR-308).
   */
  commissionDiscount: string;
  /** Drivers on this level can get financing. Only present while financing is switched on. */
  financing?: boolean;
  /**
   * Most a driver on this level can ask for as an advance, in dollars (ADR-311); `"0.00"`: none.
   * Only present while financing is switched on.
   */
  advanceLimit?: string;
}

/** The rules around the ladder, set by the administrator. */
export interface DriverLevelSettings {
  /**
   * A driver who owes the platform for more than `paymentGraceDays` stays on the lowest level
   * until they pay (a payment already reported counts as paying).
   */
  punctualPayments: boolean;
  paymentGraceDays: number;
  /**
   * A driver whose licence or medical certificate expired (with no exception in force) stays on
   * the lowest level until they renew it (ADR-308).
   */
  documentsUpToDate: boolean;
  /** Share of each weekly payout kept to repay an advance, 1 to 100 (ADR-311). */
  advanceWeeklyPercent: number;
  /**
   * Financing for drivers who reach the levels marked for it (ADR-075). Off by default; while
   * off, nothing about financing is shown or returned anywhere.
   */
  financingEnabled: boolean;
}

/** `GET /api/v1/admin/driver-levels` */
export interface DriverLevelsConfig {
  settings: DriverLevelSettings;
  levels: DriverLevelConfig[];
}

/** `PUT /api/v1/admin/driver-levels`: settings and the whole ladder; a level without `id` is new. */
export interface ReplaceDriverLevelsRequest {
  settings: DriverLevelSettings;
  levels: (Omit<DriverLevelConfig, 'id'> & { id?: string })[];
}

export interface DriverMetrics {
  trips: number;
  months: number;
  rating: { average: number | null; count: number };
  /** Suspended for low ratings (ADR-044): the driver stays on the lowest level meanwhile. */
  suspended: boolean;
  /** Owes the platform for longer than the grace days: same effect, until they pay. */
  lateOnPayments: boolean;
  /** Licence or medical certificate expired with no exception: same effect, until renewed. */
  documentsOverdue?: boolean;
  /** When the driver joined the platform's line (to estimate the next level). */
  joinedAt?: string | null;
}

/** Why a driver is held on the lowest level whatever their numbers (ADR-075, ADR-308). */
export type DriverLevelHold = 'suspended' | 'late' | 'documents';

/** One change of level, as the driver sees it. */
export interface DriverLevelChange {
  from: string | null;
  to: string | null;
  at: string;
}

/** When the next level could be reached at the driver's pace (ADR-308). */
export interface DriverLevelProjection {
  /** Venezuelan day; null when it cannot be estimated (no trips yet, or held down). */
  estimatedOn: string | null;
  /** The ratings requirement is not met: it depends on the passengers, not on the calendar. */
  needsRatings: boolean;
}

export type DriverLevelRequirementKey = 'trips' | 'months' | 'rating';

export interface DriverLevelProgress {
  key: DriverLevelRequirementKey;
  current: number;
  required: number;
  met: boolean;
}

/** `GET /api/v1/me/driver-level`: where the driver stands and what the next level asks. */
export interface MyDriverLevel {
  level: {
    id: string;
    name: string;
    position: number;
    benefits: string | null;
    since: string;
    commissionDiscount: string;
    /** Only present while financing is switched on. */
    financing?: boolean;
    advanceLimit?: string;
  } | null;
  next: {
    name: string;
    benefits: string | null;
    progress: DriverLevelProgress[];
    commissionDiscount: string;
    /** Only present while financing is switched on. */
    financing?: boolean;
    advanceLimit?: string;
  } | null;
  /** Why the driver is held on the lowest level, if so (ADR-308). */
  held: DriverLevelHold | null;
  /** When the next level could be reached, or null when there is none (ADR-308). */
  projection: DriverLevelProjection | null;
  /** The latest changes of level, newest first (ADR-308). */
  history: DriverLevelChange[];
  /** Names of the whole ladder, lowest first, to draw it. */
  ladder: string[];
  metrics: DriverMetrics;
}

/** `GET /api/v1/admin/driver-levels/drivers`: every independent driver and their level. */
export interface AdminDriverLevelRow {
  userId: string;
  name: string;
  level: string | null;
  since: string | null;
  metrics: DriverMetrics;
  held: DriverLevelHold | null;
  /** Only present while financing is switched on. */
  financingEligible?: boolean;
}
