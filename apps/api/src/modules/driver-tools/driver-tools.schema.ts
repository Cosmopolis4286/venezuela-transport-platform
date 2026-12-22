import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  EXPENSE_KINDS,
  MAINTENANCE_KINDS,
  type OwnRideMethod,
  type OwnRideMode,
} from '@vtp/shared-types';
import { trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { currency } from '../network/network.schema.js';

export const expenseKind = pgEnum('expense_kind', EXPENSE_KINDS);
export const maintenanceKind = pgEnum('maintenance_kind', MAINTENANCE_KINDS);

/** A driver's own expense (ADR-075): private, only they read it. */
export const driverExpenses = pgTable(
  'driver_expenses',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: expenseKind().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    /** Venezuelan calendar day. */
    spentOn: date({ mode: 'string' }).notNull(),
    note: text(),
    /** The departure this cost belongs to; set by the driver when writing it (ADR-199). */
    tripId: uuid().references(() => trips.id, { onDelete: 'set null' }),
    /** The driver chose to show this cost to the organization of `tripId`; private by default. */
    sharedWithOrganization: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('driver_expenses_amount_check', sql`${t.amount} > 0`),
    check(
      'driver_expenses_shared_trip_check',
      sql`${t.sharedWithOrganization} = false or ${t.tripId} is not null`,
    ),
    index('driver_expenses_trip_idx').on(t.tripId),
    index('driver_expenses_user_date_idx').on(t.userId, t.spentOn),
  ],
);

/** A maintenance reminder of the driver's vehicle: due by date and/or kilometres. */
export const maintenanceItems = pgTable(
  'maintenance_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: maintenanceKind().notNull(),
    name: text().notNull(),
    everyDays: integer(),
    everyKm: integer(),
    lastDoneOn: date({ mode: 'string' }).notNull(),
    lastDoneKm: integer(),
    /**
     * `status:dueOn:dueKm` of the last reminder sent, so each stage of each due date is reminded
     * once (claimed with an UPDATE) even with several API instances; reset when it is done again.
     */
    noticeKey: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('maintenance_items_interval_check', sql`${t.everyDays} > 0 or ${t.everyKm} > 0`),
    index('maintenance_items_user_idx').on(t.userId),
  ],
);

/** The last odometer reading the driver typed. */
export const driverOdometers = pgTable('driver_odometers', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  km: integer().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type MaintenanceRow = typeof maintenanceItems.$inferSelect;

/**
 * Rides and sales the driver did on their own, outside the platform (ADR-198). Private: only
 * their own profit report reads it. `ves_per_usd` is the BCV rate of `occurred_on`, filled by the
 * database. Voided, never edited, so a retry of the same `client_id` stays one ride.
 */
export const driverOwnRides = pgTable(
  'driver_own_rides',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: uuid().notNull(),
    mode: text().$type<OwnRideMode>().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    passengers: smallint().notNull().default(1),
    paymentMethod: text().$type<OwnRideMethod>().notNull(),
    occurredOn: date({ mode: 'string' }).notNull(),
    note: text(),
    vesPerUsd: numeric({ precision: 18, scale: 6 }),
    voidedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('driver_own_rides_amount_check', sql`${t.amount} > 0`),
    check('driver_own_rides_passengers_check', sql`${t.passengers} between 1 and 60`),
    uniqueIndex('driver_own_rides_client_key').on(t.userId, t.clientId),
    index('driver_own_rides_user_date_idx').on(t.userId, t.occurredOn),
  ],
);
