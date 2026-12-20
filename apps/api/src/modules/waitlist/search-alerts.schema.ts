import { date, index, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from '../identity/identity.schema.js';
import { stops } from '../network/network.schema.js';

/**
 * A passenger waiting for a departure to appear between two stops on a day that has none
 * (ADR-177). `notifiedAt` is set when the notice went out; past days are deleted by the sweep.
 */
export const searchAlerts = pgTable(
  'search_alerts',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'cascade' }),
    toStopId: uuid()
      .notNull()
      .references(() => stops.id, { onDelete: 'cascade' }),
    /** The day searched (Venezuelan calendar date). */
    serviceDate: date({ mode: 'string' }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    notifiedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('search_alerts_user_search_key').on(
      t.userId,
      t.fromStopId,
      t.toStopId,
      t.serviceDate,
    ),
    index('search_alerts_pending_idx').on(t.serviceDate, t.notifiedAt),
  ],
);
