import { sql } from 'drizzle-orm';
import { check, date, index, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from '../identity/identity.schema.js';
import { currency } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicles } from './fleet.schema.js';

/**
 * Money the company handed a driver of one of its vehicles ahead of their share (a "vale",
 * ADR-328). Not a cost of the vehicle: it comes off the driver's share in the day close. Not the
 * platform's advances to independent drivers (`driver_advances`, ADR-311).
 */
export const vehicleDriverAdvances = pgTable(
  'vehicle_driver_advances',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    /** Venezuelan calendar day. */
    givenOn: date({ mode: 'string' }).notNull(),
    /** Free text: the driver of the day may not have an account. */
    driverName: text(),
    /** The driver's account when the vale is tied to one (ADR-341). */
    driverUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    note: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('vehicle_driver_advances_day_idx').on(t.organizationId, t.givenOn),
    index('vehicle_driver_advances_vehicle_idx').on(t.vehicleId, t.givenOn),
    index('vehicle_driver_advances_driver_idx').on(t.driverUserId, t.givenOn),
    check('vehicle_driver_advances_amount_check', sql`${t.amount} > 0`),
  ],
);
