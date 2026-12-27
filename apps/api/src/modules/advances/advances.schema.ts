import { sql } from 'drizzle-orm';
import {
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { payouts } from '../settlements/settlements.schema.js';

/**
 * An advance a driver on a financing level asked for (ADR-311), in dollars. A driver has one open
 * advance at a time (requested, approved or sent). `repaid` is the sum of its repayments.
 */
export const driverAdvances = pgTable(
  'driver_advances',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The platform's line the driver works on: where the weekly payout that repays it is made. */
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    repaid: numeric({ precision: 12, scale: 2 }).notNull().default('0.00'),
    status: text({ enum: ['requested', 'approved', 'sent', 'repaid', 'rejected', 'cancelled'] })
      .notNull()
      .default('requested'),
    /** The level's name when it was asked, as the driver's history shows it. */
    levelName: text().notNull(),
    note: text(),
    rejectionReason: text(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    /** How and when finance transferred it. */
    method: text(),
    reference: text(),
    sentBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    sentAt: timestamp({ withTimezone: true }),
    repaidAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('driver_advances_open_key')
      .on(t.userId)
      .where(sql`${t.status} in ('requested', 'approved', 'sent')`),
    index('driver_advances_status_idx').on(t.status, t.createdAt),
    check(
      'driver_advances_amount_check',
      sql`${t.amount} > 0 and ${t.repaid} between 0 and ${t.amount}`,
    ),
  ],
);

/** Every repayment: kept from a weekly payout or paid by the driver and confirmed. */
export const driverAdvanceRepayments = pgTable(
  'driver_advance_repayments',
  {
    id: uuid().primaryKey().defaultRandom(),
    advanceId: uuid()
      .notNull()
      .references(() => driverAdvances.id, { onDelete: 'cascade' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    source: text({ enum: ['payout', 'report'] }).notNull(),
    payoutId: uuid().references(() => payouts.id, { onDelete: 'set null' }),
    reportId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('driver_advance_repayments_advance_idx').on(t.advanceId),
    // A payout repays once, and a report is confirmed once.
    uniqueIndex('driver_advance_repayments_payout_key')
      .on(t.payoutId)
      .where(sql`${t.payoutId} is not null`),
    uniqueIndex('driver_advance_repayments_report_key')
      .on(t.reportId)
      .where(sql`${t.reportId} is not null`),
    check('driver_advance_repayments_amount_check', sql`${t.amount} > 0`),
  ],
);

/** A payment of an advance the driver reported (like a commission payment, ADR-046). */
export const driverAdvanceReports = pgTable(
  'driver_advance_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    advanceId: uuid()
      .notNull()
      .references(() => driverAdvances.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    method: text().notNull(),
    reference: text().notNull(),
    status: text({ enum: ['reported', 'confirmed', 'rejected'] })
      .notNull()
      .default('reported'),
    rejectionReason: text(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One payment waiting per advance.
    uniqueIndex('driver_advance_reports_waiting_key')
      .on(t.advanceId)
      .where(sql`${t.status} = 'reported'`),
    check('driver_advance_reports_amount_check', sql`${t.amount} > 0`),
  ],
);

export type DriverAdvanceRow = typeof driverAdvances.$inferSelect;
export type DriverAdvanceReportRow = typeof driverAdvanceReports.$inferSelect;
