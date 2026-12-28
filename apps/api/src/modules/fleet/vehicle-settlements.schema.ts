import { date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicles } from './fleet.schema.js';

/**
 * Owner and driver squared up a vehicle's account through a day (ADR-329): the day close carries
 * the driver's balance only from the day after the latest one of these.
 */
export const vehicleBalanceSettlements = pgTable(
  'vehicle_balance_settlements',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    /** Venezuelan calendar day: every day up to and including it is settled. */
    throughDay: date({ mode: 'string' }).notNull(),
    note: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('vehicle_balance_settlements_vehicle_idx').on(t.vehicleId, t.throughDay)],
);
