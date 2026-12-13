import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { STAFF_CREDENTIAL_STATUSES } from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';

export const staffCredentialStatus = pgEnum('staff_credential_status', STAFF_CREDENTIAL_STATUSES);

/**
 * The QR a member shows to prove who they are (ADR-087). Only the hash of a random token is
 * kept; the code holds no personal data and grants no permission. One active credential per
 * person and organization: renewing revokes the previous one.
 */
export const staffCredentials = pgTable(
  'staff_credentials',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull(),
    status: staffCredentialStatus().notNull().default('active'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    revokedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    revokedReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('staff_credentials_token_key').on(t.tokenHash),
    uniqueIndex('staff_credentials_active_key')
      .on(t.userId, t.organizationId)
      .where(sql`${t.status} = 'active'`),
    index('staff_credentials_organization_idx').on(t.organizationId, t.status),
  ],
);
