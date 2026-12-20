import { boolean, jsonb, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { HelpContent } from '@vtp/shared-types';

/** Questions, guides and news of the help center, edited by the platform (ADR-172). */
export const helpEntries = pgTable('help_entries', {
  id: uuid().primaryKey().defaultRandom(),
  /** `faq` | `guide` | `news`. */
  kind: text().notNull(),
  /** Who sees it: `organization`, `driver`, `passenger`. */
  audiences: text().array().notNull().default([]),
  position: smallint().notNull().default(0),
  published: boolean().notNull().default(true),
  /** News only: `YYYY-MM` or `YYYY-MM-DD`. */
  date: text(),
  content: jsonb().$type<HelpContent>().notNull().default({}),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
