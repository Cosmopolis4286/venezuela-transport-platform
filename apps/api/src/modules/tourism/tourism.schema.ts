import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  timestamp,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  TOURISM_BOOKING_STATUSES,
  TOURISM_DEPARTURE_STATUSES,
  TOURISM_KINDS,
  type TourismText,
} from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

export const tourismKind = pgEnum('tourism_kind', TOURISM_KINDS);

/** Packages, experiences and places the platform publishes on its tourism page (ADR-117). */
export const tourismItems = pgTable(
  'tourism_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull(),
    kind: tourismKind().notNull(),
    published: boolean().notNull().default(false),
    featured: boolean().notNull().default(false),
    position: smallint().notNull().default(100),
    city: text().notNull(),
    state: text().notNull(),
    priceFrom: numeric({ precision: 12, scale: 2 }),
    durationLabel: text(),
    /** More photos (https), after the cover (ADR-253). */
    gallery: jsonb().$type<string[]>().notNull().default([]),
    /** `{ es: { title, summary, body }, en?: …, 'pt-BR'?: … }` */
    content: jsonb().$type<Record<string, TourismText>>().notNull().default({}),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** The operator that sells it (ADR-261); null: the platform's own offer. */
    organizationId: uuid().references(() => organizations.id, { onDelete: 'restrict' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('tourism_items_slug_idx').on(t.slug),
    index('tourism_items_organization_idx').on(t.organizationId),
    index('tourism_items_list_idx').on(t.published, t.kind, t.position),
  ],
);

export const tourismDepartureStatus = pgEnum(
  'tourism_departure_status',
  TOURISM_DEPARTURE_STATUSES,
);

/** A dated departure of an offer with a seat limit (ADR-254). */
export const tourismDepartures = pgTable(
  'tourism_departures',
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => tourismItems.id, { onDelete: 'cascade' }),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    capacity: smallint().notNull(),
    /** US$ per person; null: the offer's «desde». */
    price: numeric({ precision: 12, scale: 2 }),
    status: tourismDepartureStatus().notNull().default('open'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('tourism_departures_item_start_idx').on(t.itemId, t.startsAt),
    index('tourism_departures_start_idx').on(t.status, t.startsAt),
  ],
);

export const tourismBookingStatus = pgEnum('tourism_booking_status', TOURISM_BOOKING_STATUSES);

/** Seats a traveler reserved on a departure; held until paid (ADR-262). */
export const tourismBookings = pgTable(
  'tourism_bookings',
  {
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    departureId: uuid()
      .notNull()
      .references(() => tourismDepartures.id, { onDelete: 'restrict' }),
    seats: smallint().notNull(),
    /** US$ per person when booked, and the total. */
    unitPrice: numeric({ precision: 12, scale: 2 }).notNull(),
    total: numeric({ precision: 12, scale: 2 }).notNull(),
    contactName: text().notNull(),
    contactPhone: text().notNull(),
    status: tourismBookingStatus().notNull().default('pending_payment'),
    paymentDueAt: timestamp({ withTimezone: true }),
    confirmedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('tourism_bookings_code_idx').on(t.code),
    index('tourism_bookings_user_idx').on(t.userId, t.createdAt),
    index('tourism_bookings_departure_idx').on(t.departureId, t.status),
  ],
);

/** A photo uploaded for an offer's gallery, served publicly by id (ADR-265). */
export const tourismPhotos = pgTable(
  'tourism_photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => tourismItems.id, { onDelete: 'cascade' }),
    storageKey: text().notNull(),
    contentType: text().notNull(),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tourism_photos_item_idx').on(t.itemId)],
);

/** What a traveler thought of a trip they paid and took; one per booking (ADR-265). */
export const tourismReviews = pgTable(
  'tourism_reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid()
      .notNull()
      .references(() => tourismBookings.id, { onDelete: 'restrict' }),
    itemId: uuid()
      .notNull()
      .references(() => tourismItems.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    rating: smallint().notNull(),
    comment: text(),
    /** Hidden by the platform's staff: not shown, not counted. */
    hidden: boolean().notNull().default(false),
    /** The operator's or the platform's answer, shown under the opinion. */
    reply: text(),
    repliedAt: timestamp({ withTimezone: true }),
    repliedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tourism_reviews_booking_idx').on(t.bookingId),
    index('tourism_reviews_item_idx').on(t.itemId, t.hidden, t.createdAt),
    check('tourism_reviews_rating_check', sql`${t.rating} between 1 and 5`),
  ],
);
