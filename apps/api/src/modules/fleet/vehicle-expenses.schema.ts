import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { driverExpenses, expenseKind } from '../driver-tools/driver-tools.schema.js';
import { users } from '../identity/identity.schema.js';
import { currency } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicles } from './fleet.schema.js';

/**
 * What a company spends on one of its vehicles (ADR-290): written by whoever handles its money,
 * visible to the company. Not the drivers' private expenses (`driver_expenses`, ADR-076).
 */
export const vehicleExpenses = pgTable(
  'vehicle_expenses',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    kind: expenseKind().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    /** Venezuelan calendar day. */
    spentOn: date({ mode: 'string' }).notNull(),
    note: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /**
     * The cost a driver shared that this one is the same as (ADR-292). The shared one is not
     * subtracted again in the unit's profitability. One company cost per shared cost.
     */
    coversDriverExpenseId: uuid().references(() => driverExpenses.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('vehicle_expenses_amount_check', sql`${t.amount} > 0`),
    index('vehicle_expenses_vehicle_idx').on(t.vehicleId, t.spentOn),
    index('vehicle_expenses_org_idx').on(t.organizationId, t.spentOn),
    uniqueIndex('vehicle_expenses_covers_key')
      .on(t.coversDriverExpenseId)
      .where(sql`${t.coversDriverExpenseId} is not null`),
  ],
);

export type VehicleExpenseRow = typeof vehicleExpenses.$inferSelect;
