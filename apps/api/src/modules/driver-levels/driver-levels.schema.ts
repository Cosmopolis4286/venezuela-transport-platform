import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps, users } from '../identity/identity.schema.js';

/** The ladder of levels for independent drivers, as the administrator defined it (ADR-075). */
export const driverLevels = pgTable(
  'driver_levels',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Rank: 0 is the lowest level. */
    position: integer().notNull(),
    name: text().notNull(),
    minTrips: integer().notNull().default(0),
    minMonths: integer().notNull().default(0),
    minRating: numeric({ precision: 3, scale: 2 }),
    minRatedTrips: integer().notNull().default(0),
    benefits: text(),
    /** Points off the independent drivers' commission on this level (ADR-308). */
    commissionDiscount: numeric({ precision: 4, scale: 2 }).notNull().default('0.00'),
    /** Most a driver on this level can ask for as an advance, dollars (ADR-311). */
    advanceLimit: numeric({ precision: 12, scale: 2 }).notNull().default('0.00'),
    /** Drivers on this level can get financing (shown only while financing is switched on). */
    financing: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [index('driver_levels_position_idx').on(t.position)],
);

/** The rules around the ladder. A single row (`id = 1`); no row means the defaults. */
export const driverLevelSettings = pgTable('driver_level_settings', {
  id: integer().primaryKey().default(1),
  punctualPayments: boolean().notNull().default(true),
  paymentGraceDays: smallint().notNull().default(2),
  /** An expired licence or medical certificate keeps the driver on the lowest level (ADR-308). */
  documentsUpToDate: boolean().notNull().default(true),
  /** Share of each weekly payout kept to repay an advance (ADR-311). */
  advanceWeeklyPercent: smallint().notNull().default(50),
  financingEnabled: boolean().notNull().default(false),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Where each independent driver stands now, with the numbers that put them there. */
export const driverLevelStatus = pgTable('driver_level_status', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Null when the ladder has no level the driver meets (or it was emptied). */
  levelId: uuid().references(() => driverLevels.id, { onDelete: 'set null' }),
  since: timestamp({ withTimezone: true }).notNull().defaultNow(),
  trips: integer().notNull().default(0),
  months: integer().notNull().default(0),
  ratingAverage: numeric({ precision: 3, scale: 2 }),
  ratingCount: integer().notNull().default(0),
  /** Since when the driver has been owing the platform, seen by the hourly check. */
  debtSince: timestamp({ withTimezone: true }),
  evaluatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Every promotion or demotion, with the level names as they were then. */
export const driverLevelChanges = pgTable(
  'driver_level_changes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromName: text(),
    toName: text(),
    /** Why the driver is on the lowest level when it is not by numbers: suspended, late, documents. */
    held: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('driver_level_changes_user_idx').on(t.userId, t.createdAt)],
);

export type DriverLevelRow = typeof driverLevels.$inferSelect;
