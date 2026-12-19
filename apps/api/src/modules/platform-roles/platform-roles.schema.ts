import { boolean, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { platformRole, users } from '../identity/identity.schema.js';

/**
 * Edits to what a platform role may do, as differences from the defaults in shared-types
 * (ADR-153): `granted` adds a permission the role lacks, `false` takes one away.
 */
export const platformRolePermissions = pgTable(
  'platform_role_permissions',
  {
    role: platformRole().notNull(),
    permission: text().notNull(),
    granted: boolean().notNull(),
    updatedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.role, t.permission] })],
);
