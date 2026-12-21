import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { currency, routes, stops } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

/**
 * Passengers who paid a driver in cash (ADR-033), for reports only: the amount is the published
 * fare × passengers, there is no service fee and nothing is settled.
 */
export const cashSales = pgTable(
  'cash_sales',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'restrict' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    passengers: integer().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    /** Venezuelan calendar day. */
    serviceDate: date({ mode: 'string' }).notNull(),
    driverUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /**
     * The trip the driver was running when they sold (ADR-190): the one of that route
     * assigned to them that has departed and not arrived. Null when it cannot be told; the trip closing then
     * falls back to route, day and driver.
     */
    tripId: uuid().references(() => trips.id, { onDelete: 'set null' }),
    /** Chosen by the phone (ADR-051): a sale sent twice, e.g. after no signal, is kept once. */
    clientId: uuid(),
    /** BCV bolívares per dollar the day it was recorded, filled by the database (ADR-194). */
    vesPerUsd: numeric({ precision: 18, scale: 6 }),
    voidedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('cash_sales_passengers_check', sql`${t.passengers} between 1 and 60`),
    index('cash_sales_organization_date_idx').on(t.organizationId, t.serviceDate),
    index('cash_sales_driver_date_idx').on(t.driverUserId, t.serviceDate),
    index('cash_sales_trip_idx').on(t.tripId),
    uniqueIndex('cash_sales_driver_client_idx').on(t.driverUserId, t.clientId),
  ],
);

export type CashSaleRow = typeof cashSales.$inferSelect;
