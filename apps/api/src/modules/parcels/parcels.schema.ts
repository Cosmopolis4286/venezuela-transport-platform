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
import { PARCEL_PAYERS, PARCEL_SIZES, PARCEL_STATUSES } from '@vtp/shared-types';
import { users } from '../identity/identity.schema.js';
import { currency, routes, stops } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { trips } from '../bookings/bookings.schema.js';

/**
 * Parcels (ADR-126): a bulk sent on a route of an operator. The operator charges in cash; nothing is
 * settled and there is no service fee yet.
 */
export const parcels = pgTable(
  'parcels',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Tracking code (see `PARCEL_CODE_ALPHABET`). */
    code: text().notNull(),
    /** 4 digits the receiver shows to take it. */
    pin: text().notNull(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'restrict' }),
    /** Concrete departure; null is kept for parcels created before trip assignment was added. */
    tripId: uuid().references(() => trips.id, { onDelete: 'restrict' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'restrict' }),
    status: text({ enum: PARCEL_STATUSES }).notNull().default('registered'),
    senderName: text().notNull(),
    senderPhone: text().notNull(),
    receiverName: text().notNull(),
    receiverPhone: text().notNull(),
    description: text().notNull(),
    size: text({ enum: PARCEL_SIZES }).notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: currency().notNull(),
    payer: text({ enum: PARCEL_PAYERS }).notNull(),
    registeredByUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    loadedAt: timestamp({ withTimezone: true }),
    arrivedAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    deliveredByUserId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    /** When the operator actually received the parcel charge; null until collected. */
    collectedAt: timestamp({ withTimezone: true }),
    collectedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('parcels_code_idx').on(t.code),
    index('parcels_organization_status_idx').on(t.organizationId, t.status, t.createdAt),
    index('parcels_trip_status_idx').on(t.tripId, t.status),
    check('parcels_amount_check', sql`${t.amount} > 0`),
  ],
);

export type ParcelRow = typeof parcels.$inferSelect;
