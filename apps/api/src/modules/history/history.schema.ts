import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { CHANGE_ENTITIES } from '@vtp/shared-types';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

export const changeEntity = pgEnum('change_entity', CHANGE_ENTITIES);

/**
 * Append-only: one row per value that changed in a table that keeps only its current value
 * (ADR-098). Nothing here is edited or deleted.
 */
export const changeHistory = pgTable(
  'change_history',
  {
    id: uuid().primaryKey().defaultRandom(),
    entity: changeEntity().notNull(),
    key: text().notNull(),
    label: text(),
    organizationId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
    /** JSON text (`"36.5"`, `{…}`): jsonb would turn a string back into a number on read. */
    fromValue: text(),
    toValue: text(),
    changedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('change_history_entity_idx').on(t.entity, t.createdAt),
    index('change_history_org_idx').on(t.organizationId, t.createdAt),
  ],
);
