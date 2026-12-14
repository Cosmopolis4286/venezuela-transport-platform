import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  INSPECTION_OUTCOMES,
  STAFF_CREDENTIAL_STATUSES,
  type InspectionItem,
} from '@vtp/shared-types';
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

export const inspectionOutcome = pgEnum('inspection_outcome', INSPECTION_OUTCOMES);

/**
 * A vehicle inspection recorded after scanning its sticker (ADR-089). It is a log: it never
 * blocks the vehicle or changes its papers, and it is never edited or deleted.
 */
export const vehicleInspections = pgTable(
  'vehicle_inspections',
  {
    id: uuid().primaryKey().defaultRandom(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    inspectorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    outcome: inspectionOutcome().notNull(),
    problems: jsonb().$type<InspectionItem[]>().notNull().default([]),
    notes: text(),
    ...timestamps,
  },
  (t) => [index('vehicle_inspections_vehicle_idx').on(t.vehicleId, t.createdAt)],
);

/**
 * A photo of an inspection (ADR-104), kept in private file storage. Sent by the inspector in the
 * minutes after recording it; never edited. Purged after a year (the inspection itself stays).
 */
export const vehicleInspectionPhotos = pgTable(
  'vehicle_inspection_photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    inspectionId: uuid()
      .notNull()
      .references(() => vehicleInspections.id, { onDelete: 'cascade' }),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    storageKey: text().notNull(),
    contentType: text().notNull(),
    ...timestamps,
  },
  (t) => [index('vehicle_inspection_photos_inspection_idx').on(t.inspectionId, t.createdAt)],
);
