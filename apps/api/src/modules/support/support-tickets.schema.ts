import { index, pgTable, smallint, text, timestamp, uuid, boolean } from 'drizzle-orm/pg-core';
import { bookings } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

/** A support request a person sent from the help center (ADR-237). */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Short code to quote, `SOP-4K7Q2M`. */
    code: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The app the person writes from, so that the answer's push reaches it. */
    app: text().notNull().default('passenger'),
    category: text().notNull(),
    subject: text().notNull(),
    /** `open` | `answered` | `closed`. */
    status: text().notNull().default('open'),
    bookingId: uuid().references(() => bookings.id, { onDelete: 'set null' }),
    /** The company a request of the `organization` category is about (ADR-344). */
    organizationId: uuid().references(() => organizations.id, { onDelete: 'set null' }),
    /** When the person last opened the thread: support wrote after it ⇒ unread. */
    userSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp({ withTimezone: true }),
    ratingStars: smallint(),
    ratingComment: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('support_tickets_user_idx').on(table.userId, table.updatedAt),
    index('support_tickets_status_idx').on(table.status, table.updatedAt),
  ],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    ticketId: uuid()
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    /** The person, or the staff member who answered (never shown to the person). */
    authorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    fromStaff: boolean().notNull().default(false),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('support_messages_ticket_idx').on(table.ticketId, table.createdAt)],
);

export type SupportTicketRow = typeof supportTickets.$inferSelect;
export type SupportMessageRow = typeof supportMessages.$inferSelect;
