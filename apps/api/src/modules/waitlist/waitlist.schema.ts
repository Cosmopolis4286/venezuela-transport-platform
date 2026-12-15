import { index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from '../identity/identity.schema.js';
import { routes } from '../network/network.schema.js';

/**
 * Passengers waiting for a route that is not running to run again (ADR-128). One row per passenger
 * and route; `notifiedAt` is set when the route resumes and the notice went out.
 */
export const routeWaitlist = pgTable(
  'route_waitlist',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routeId: uuid()
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    notifiedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.routeId] }),
    index('route_waitlist_route_idx').on(t.routeId),
  ],
);
