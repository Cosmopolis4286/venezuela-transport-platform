import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { bookings } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';

/**
 * A passenger's stars and comment about a line (taxi, moto or bus company), once per taxi ride or
 * booking (ADR-073). Anonymous to the public; staff can hide an abusive one, which keeps the row.
 */
export const lineReviews = pgTable(
  'line_reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    authorUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /** Exactly one of the two: the ride or the booking reviewed. */
    taxiRideId: uuid().references(() => taxiRides.id, { onDelete: 'cascade' }),
    bookingId: uuid().references(() => bookings.id, { onDelete: 'cascade' }),
    rating: smallint().notNull(),
    comment: text(),
    hiddenAt: timestamp({ withTimezone: true }),
    hiddenByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    hideReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('line_reviews_taxi_ride_key')
      .on(t.taxiRideId)
      .where(sql`${t.taxiRideId} is not null`),
    uniqueIndex('line_reviews_booking_key')
      .on(t.bookingId)
      .where(sql`${t.bookingId} is not null`),
    index('line_reviews_organization_idx').on(t.organizationId, t.createdAt),
    check('line_reviews_rating_check', sql`${t.rating} between 1 and 5`),
    check(
      'line_reviews_one_source_check',
      sql`(${t.taxiRideId} is null) <> (${t.bookingId} is null)`,
    ),
  ],
);

export type LineReviewRow = typeof lineReviews.$inferSelect;
