import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { TERMINAL_LINK_STATUSES } from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

export const terminalLinkStatus = pgEnum('terminal_link_status', TERMINAL_LINK_STATUSES);

/**
 * A line operating at a terminal (ADR-091): the line asks, the terminal accepts, either can end
 * it. Only an active link lets the terminal read the line's QR codes. History is kept (`ended`).
 */
export const terminalLinks = pgTable(
  'terminal_links',
  {
    id: uuid().primaryKey().defaultRandom(),
    terminalOrganizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    lineOrganizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    status: terminalLinkStatus().notNull().default('pending'),
    requestedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    acceptedAt: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
    endedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    // One open (pending or active) link per terminal and line.
    uniqueIndex('terminal_links_open_key')
      .on(t.terminalOrganizationId, t.lineOrganizationId)
      .where(sql`${t.status} in ('pending', 'active')`),
    index('terminal_links_line_idx').on(t.lineOrganizationId, t.status),
  ],
);
