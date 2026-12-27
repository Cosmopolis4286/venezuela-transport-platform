import type { Currency } from './network.js';

/**
 * `GET /admin/overview` — what the platform's staff see first (ADR-283): the queues waiting for a
 * decision, how long the oldest one has waited, and how the day is going. One read for the home
 * page, the bell and the sidebar badges, instead of one list per queue.
 */

/** Queues of work for platform staff, most urgent first. */
export const ADMIN_QUEUE_KEYS = [
  'safety',
  'refunds',
  'applications',
  'organizations',
  'renewals',
  'photos',
  'problem_reports',
  'support',
  'road_reports',
  'stop_proposals',
] as const;
export type AdminQueueKey = (typeof ADMIN_QUEUE_KEYS)[number];

/** A queue the caller's role may act on. A queue the role cannot see is not in the list. */
export interface AdminQueue {
  key: AdminQueueKey;
  count: number;
  /** When the oldest item started waiting (UTC ISO); null when the queue is empty. */
  oldestAt: string | null;
}

export interface AdminDayFigures {
  /** Bookings paid. */
  bookings: number;
  /** Fares of those bookings, per fare currency. */
  sales: { currency: Currency; amount: string }[];
  newUsers: number;
  taxiRides: number;
}

export interface AdminDaySummary {
  /** Venezuelan day, `YYYY-MM-DD`. */
  date: string;
  /** Today since midnight. */
  today: AdminDayFigures;
  /** Yesterday up to the same time of day, so the two are comparable. */
  yesterday: AdminDayFigures;
  /** Today's departures by state. */
  trips: { scheduled: number; inRoute: number; arrived: number; cancelled: number };
}

export interface AdminOverview {
  generatedAt: string;
  queues: AdminQueue[];
  /** Null for a role without `metrics.view`. */
  day: AdminDaySummary | null;
}

/** Hours a queue's oldest item may wait before the page marks it as late. */
export const ADMIN_QUEUE_LATE_HOURS: Record<AdminQueueKey, number> = {
  safety: 0,
  refunds: 48,
  applications: 24,
  organizations: 48,
  renewals: 48,
  photos: 48,
  problem_reports: 48,
  support: 24,
  road_reports: 12,
  stop_proposals: 48,
};

/** Whether the oldest waiting item of a queue is past its limit. */
export function adminQueueIsLate(queue: AdminQueue, now: number): boolean {
  if (queue.count === 0 || !queue.oldestAt) return false;
  const hours = (now - Date.parse(queue.oldestAt)) / 3_600_000;
  return hours >= ADMIN_QUEUE_LATE_HOURS[queue.key];
}
