import { sql } from 'drizzle-orm';
import { check, numeric, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { SPLIT_MODES } from '@vtp/shared-types';
import { users } from '../identity/identity.schema.js';
import { currency } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicles } from './fleet.schema.js';

export const splitMode = pgEnum('split_mode', SPLIT_MODES);

/**
 * How a vehicle's net is shared between its owner and its driver in the day close (ADR-327):
 * a percentage for the owner or a daily quota the driver pays. At most one rule per vehicle.
 */
export const vehicleSplitRules = pgTable(
  'vehicle_split_rules',
  {
    vehicleId: uuid()
      .primaryKey()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    mode: splitMode().notNull(),
    /** `percent`: the owner's share, 0 to 100. */
    ownerPercent: numeric({ precision: 5, scale: 2 }),
    /** `quota`: the daily amount and its currency. */
    quotaAmount: numeric({ precision: 12, scale: 2 }),
    quotaCurrency: currency(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'vehicle_split_rules_shape',
      sql`(${t.mode} = 'percent' AND ${t.ownerPercent} BETWEEN 0 AND 100 AND ${t.quotaAmount} IS NULL AND ${t.quotaCurrency} IS NULL)
        OR (${t.mode} = 'quota' AND ${t.quotaAmount} > 0 AND ${t.quotaCurrency} IS NOT NULL AND ${t.ownerPercent} IS NULL)`,
    ),
  ],
);
