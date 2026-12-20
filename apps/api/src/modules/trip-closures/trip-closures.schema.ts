import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { CashAmount, TripClosureDiscrepancy, TripClosureStatus } from '@vtp/shared-types';
import { trips } from '../bookings/bookings.schema.js';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

/**
 * The cash closing of one trip (ADR-186): what the driver declared against what the system
 * expected, frozen when it was made. One per trip (a second close is refused), so a retry after a
 * lost answer cannot double anything; it never moves money.
 */
export const tripClosures = pgTable(
  'trip_closures',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    tripId: uuid()
      .notNull()
      .unique('trip_closures_trip_key')
      .references(() => trips.id, { onDelete: 'restrict' }),
    closedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    closedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    manifestPassengers: integer().notNull(),
    boardedPassengers: integer().notNull(),
    expectedCash: jsonb().$type<CashAmount[]>().notNull(),
    declaredCash: jsonb().$type<CashAmount[]>().notNull(),
    discrepancies: jsonb().$type<TripClosureDiscrepancy[]>().notNull(),
    status: text().$type<TripClosureStatus>().notNull(),
    notes: text(),
    reviewedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    reviewNotes: text(),
    ...timestamps,
  },
  (t) => [index('trip_closures_organization_idx').on(t.organizationId, t.closedAt)],
);

export type TripClosureRow = typeof tripClosures.$inferSelect;
