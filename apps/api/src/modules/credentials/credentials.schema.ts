import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { STAFF_CREDENTIAL_STATUSES } from '@vtp/shared-types';
import { vehicles } from '../fleet/fleet.schema.js';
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

/**
 * The QR sticker of a vehicle (ADR-088). The token is stored as is, not hashed: a sticker has to
 * be reprinted, it is public once stuck on the vehicle, holds nothing personal and grants nothing.
 * One active per vehicle; replacing it revokes the previous one.
 */
export const vehicleCodes = pgTable(
  'vehicle_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    token: text().notNull(),
    status: staffCredentialStatus().notNull().default('active'),
    revokedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('vehicle_codes_token_key').on(t.token),
    uniqueIndex('vehicle_codes_active_key')
      .on(t.vehicleId)
      .where(sql`${t.status} = 'active'`),
  ],
);
