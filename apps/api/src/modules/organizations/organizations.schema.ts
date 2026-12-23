import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  ORGANIZATION_DOCUMENT_KINDS,
  ORGANIZATION_DOCUMENT_STATUSES,
  ORGANIZATION_ROLES,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
} from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';

export const organizationType = pgEnum('organization_type', ORGANIZATION_TYPES);
export const organizationStatus = pgEnum('organization_status', ORGANIZATION_STATUSES);
export const organizationRole = pgEnum('organization_role', ORGANIZATION_ROLES);
export const contactKind = pgEnum('contact_kind', ['email', 'phone']);
export const invitationStatus = pgEnum('invitation_status', [
  'pending',
  'accepted',
  'declined',
  'revoked',
]);

/** Bus companies, taxi lines and terminals. */
export const organizations = pgTable(
  'organizations',
  {
    id: uuid().primaryKey().defaultRandom(),
    type: organizationType().notNull(),
    legalName: text().notNull(),
    tradeName: text(),
    /** Private, organization-owned brand mark; null uses the type-specific default. */
    brandLogoKey: text(),
    brandLogoContentType: text(),
    brandLogoUpdatedAt: timestamp({ withTimezone: true }),
    /** Normalized `J-12345678-9`. */
    rif: text().notNull(),
    status: organizationStatus().notNull().default('pending_review'),
    phone: text(),
    email: text(),
    state: text(),
    city: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    reviewNotes: text(),
    /**
     * A taxi or motorcycle line the platform runs for independent drivers (ADR-039): only platform
     * admins create it, its drivers use only their own vehicles and join when their KYC passes.
     */
    operatedByPlatform: boolean().notNull().default(false),
    /**
     * A taxi or motorcycle line shows how many of its drivers are available near a terminal on a
     * public map, with the privacy limits of ADR-063.
     */
    availabilityMap: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('organizations_rif_key').on(t.rif),
    index('organizations_status_idx').on(t.status),
    // One line for independent drivers per vehicle type (ADR-039): they join it without choosing.
    uniqueIndex('organizations_platform_line_key')
      .on(t.type)
      .where(sql`${t.operatedByPlatform}`),
  ],
);

/** One role per person per organization. */
export const memberships = pgTable(
  'organization_memberships',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: organizationRole().notNull(),
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    index('organization_memberships_user_idx').on(t.userId),
  ],
);

/**
 * Addressed to an e-mail or phone, not to a link: the invitee accepts after signing in with that
 * contact verified, so a forwarded or intercepted message is useless to anyone else.
 */
export const invitations = pgTable(
  'organization_invitations',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    contactKind: contactKind().notNull(),
    /** Normalized: E.164 phone or lower-case e-mail. */
    destination: text().notNull(),
    role: organizationRole().notNull(),
    status: invitationStatus().notNull().default('pending'),
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    acceptedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    respondedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // At most one open invitation per person per organization.
    uniqueIndex('organization_invitations_pending_key')
      .on(t.organizationId, t.destination)
      .where(sql`${t.status} = 'pending'`),
    index('organization_invitations_destination_idx').on(t.destination, t.status),
  ],
);

export type OrganizationRow = typeof organizations.$inferSelect;
export type MembershipRow = typeof memberships.$inferSelect;
export type InvitationRow = typeof invitations.$inferSelect;

/**
 * A one-use code for a driver without e-mail (ADR-061). Only its HMAC is stored; the code is shown
 * once, when the owner or an administrator creates it. `userId` is set when it is a new code for a
 * driver who already joined (a lost phone): using it signs that same account in again.
 */
export const accessCodes = pgTable(
  'access_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    /** `independent`: made by platform staff for a driver without e-mail (ADR-065). */
    kind: text().notNull().default('driver'),
    /** Independent codes only, until used: to refuse a second code for the same person. */
    documentType: text(),
    documentNumber: text(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    codeHash: text().notNull(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('access_codes_hash_key').on(t.codeHash),
    index('access_codes_organization_idx').on(t.organizationId, t.createdAt),
    check('access_codes_kind_check', sql`${t.kind} in ('driver', 'independent')`),
  ],
);

export type AccessCodeRow = typeof accessCodes.$inferSelect;

/**
 * Papers an organization hands in to be affiliated (ADR-204): RIF, constitutive act, transport
 * permit, legal representative's ID. Bytes live in FileStorage under `storageKey`. One file per
 * kind: uploading again replaces it and sends it back to review.
 */
export const organizationDocuments = pgTable(
  'organization_documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    kind: text({ enum: ORGANIZATION_DOCUMENT_KINDS }).notNull(),
    storageKey: text().notNull(),
    /** Display only: sanitized, never used to build paths. */
    fileName: text().notNull(),
    contentType: text({ enum: ['image/jpeg', 'image/png', 'application/pdf'] }).notNull(),
    sizeBytes: integer().notNull(),
    sha256: text().notNull(),
    expiresOn: date({ mode: 'string' }),
    status: text({ enum: ORGANIZATION_DOCUMENT_STATUSES }).notNull().default('pending'),
    rejectionReason: text(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    uploadedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /**
     * Set when retention erased the file (ADR-218). The row stays as evidence of what was handed
     * in and reviewed: kind, name, size, SHA-256 and the decision.
     */
    erasedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('organization_documents_kind_key').on(t.organizationId, t.kind)],
);

export type OrganizationDocumentRow = typeof organizationDocuments.$inferSelect;
