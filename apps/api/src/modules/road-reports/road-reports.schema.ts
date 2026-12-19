import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from '../identity/identity.schema.js';
import { routes } from '../network/network.schema.js';

/**
 * A report about the state of the road or the service (ADR-128). Pending until a moderator
 * verifies it; it expires on its own (`expires_at`), so nothing here ever suspends a route.
 */
export const roadReports = pgTable(
  'road_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    reporterUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    category: text().notNull(),
    place: text().notNull(),
    note: text(),
    routeId: uuid().references(() => routes.id, { onDelete: 'set null' }),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    /** Photo of the problem (ADR-137), private until the report is verified. Null when none or purged. */
    evidenceKey: text(),
    evidenceContentType: text(),
    /** `pending`, `verified`, `resolved` or `rejected`. Expiry is derived from `expires_at`. */
    status: text().notNull().default('pending'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    moderatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    moderatedAt: timestamp({ withTimezone: true }),
    moderationNote: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('road_reports_status_expires_idx').on(t.status, t.expiresAt),
    index('road_reports_reporter_idx').on(t.reporterUserId, t.createdAt),
    index('road_reports_route_idx').on(t.routeId),
    check(
      'road_reports_status_check',
      sql`${t.status} in ('pending', 'verified', 'resolved', 'rejected')`,
    ),
  ],
);

/** One vote per person per report: «sigue ahí» or «ya pasó». The reporter's own vote is `still_there`. */
export const roadReportConfirmations = pgTable(
  'road_report_confirmations',
  {
    reportId: uuid()
      .notNull()
      .references(() => roadReports.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.reportId, t.userId] }),
    check('road_report_confirmations_kind_check', sql`${t.kind} in ('still_there', 'cleared')`),
  ],
);
