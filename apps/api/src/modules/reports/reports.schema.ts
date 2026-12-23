import { date, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organizations } from '../organizations/organizations.schema.js';

/**
 * The weekly "routes that lost money" note was already decided for an organization and week
 * (ADR-200). One row per organization and Monday, inserted with `on conflict do nothing`, so the
 * note goes out once even with several API instances.
 */
export const profitabilityDigests = pgTable(
  'profitability_digests',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    /** The Monday (Venezuelan time) of the week the note was sent in. */
    weekStart: date().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.weekStart] })],
);
