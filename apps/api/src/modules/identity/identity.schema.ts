import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { AUTH_CLIENTS, OTP_CHANNELS, OTP_PURPOSES, PLATFORM_ROLES } from '@vtp/shared-types';
import { citext } from '../../database/column-types.js';

export const userStatus = pgEnum('user_status', ['active', 'suspended', 'deleted']);
export const authClient = pgEnum('auth_client', AUTH_CLIENTS);
export const otpChannel = pgEnum('otp_channel', OTP_CHANNELS);
export const otpPurpose = pgEnum('otp_purpose', OTP_PURPOSES);
export const platformRole = pgEnum('platform_role', PLATFORM_ROLES);

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: citext(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    /** E.164. */
    phone: text(),
    phoneVerifiedAt: timestamp({ withTimezone: true }),
    /** Null for passwordless (OTP-only) accounts. */
    passwordHash: text(),
    /** AES-256-GCM encrypted TOTP secret; null until MFA enrollment starts. */
    mfaSecretEncrypted: text(),
    /** Set only after the first valid TOTP confirmation. */
    mfaEnabledAt: timestamp({ withTimezone: true }),
    firstName: text(),
    lastName: text(),
    /** Private profile photo stored through FILE_STORAGE; never a public URL. */
    profilePhotoKey: text(),
    profilePhotoContentType: text(),
    profilePhotoUpdatedAt: timestamp({ withTimezone: true }),
    status: userStatus().notNull().default('active'),
    /** Set when a platform reviewer approves the user's KYC application. */
    identityVerifiedAt: timestamp({ withTimezone: true }),
    /** Platform staff only (granted with `pnpm platform:grant`); null for everyone else. */
    platformRole: platformRole(),
    /** Version of the Terms and Privacy Policy accepted (`LEGAL_VERSION`), and when. */
    termsVersion: text(),
    termsAcceptedAt: timestamp({ withTimezone: true }),
    /** Set when the person deleted the account (`status = deleted`, personal data erased). */
    deletedAt: timestamp({ withTimezone: true }),
    /**
     * A guest of the passenger app (ADR-034): no e-mail, phone or password; its session lives on
     * one phone. Becomes a normal account (keeping its trips) when the person registers.
     */
    guest: boolean().notNull().default(false),
    /**
     * A driver who joined a company with an access code (ADR-061): no e-mail, phone or password;
     * the session lives on the phone and the company gives a new code if it is lost.
     */
    codeOnly: boolean().notNull().default(false),
    /** When and why staff blocked the account (`status = suspended`, ADR-078); null otherwise. */
    blockedAt: timestamp({ withTimezone: true }),
    blockedReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    uniqueIndex('users_phone_key').on(t.phone),
    // A deleted account keeps no contact (its personal data was erased); a guest never had one.
    check(
      'users_contact_present',
      sql`${t.email} is not null or ${t.phone} is not null or ${t.deletedAt} is not null or ${t.guest} or ${t.codeOnly}`,
    ),
  ],
);

/**
 * One row per signed-in device/app. Tokens are opaque; only their HMAC is stored.
 * Refreshing rotates both tokens; presenting the previous refresh token again means it was
 * stolen or replayed, so the whole session is revoked.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    client: authClient().notNull(),
    accessTokenHash: text().notNull(),
    accessExpiresAt: timestamp({ withTimezone: true }).notNull(),
    refreshTokenHash: text().notNull(),
    previousRefreshTokenHash: text(),
    refreshExpiresAt: timestamp({ withTimezone: true }).notNull(),
    userAgent: text(),
    ip: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
    revokedReason: text(),
    /** Set after this device/session completes the second factor. */
    mfaVerifiedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('sessions_access_token_hash_key').on(t.accessTokenHash),
    uniqueIndex('sessions_refresh_token_hash_key').on(t.refreshTokenHash),
    index('sessions_previous_refresh_token_hash_idx').on(t.previousRefreshTokenHash),
    index('sessions_user_idx').on(t.userId),
  ],
);

/** One-time recovery codes for MFA: only their hash is stored; a used code keeps its `usedAt`. */
export const mfaRecoveryCodes = pgTable(
  'mfa_recovery_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text().notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mfa_recovery_codes_code_hash_key').on(t.codeHash),
    index('mfa_recovery_codes_user_used_idx').on(t.userId, t.usedAt),
  ],
);

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid().primaryKey().defaultRandom(),
    channel: otpChannel().notNull(),
    /** Normalized: E.164 phone or lower-case e-mail. */
    destination: text().notNull(),
    purpose: otpPurpose().notNull(),
    /** Set for `verify_contact`: the signed-in user who asked to verify this destination. */
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    consumedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('otp_challenges_destination_created_idx').on(t.destination, t.createdAt),
    index('otp_challenges_user_idx').on(t.userId),
  ],
);

/** A passkey (WebAuthn credential) of a person: only its public key is kept (ADR-355). */
export const passkeys = pgTable(
  'passkeys',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The authenticator's credential id, base64url. */
    credentialId: text().notNull(),
    /** COSE public key, base64url. */
    publicKey: text().notNull(),
    /** The authenticator's signature counter; it must only go up (cloned keys show as a drop). */
    counter: bigint({ mode: 'number' }).notNull().default(0),
    /** Comma-separated WebAuthn transports (`internal`, `hybrid`, …), as the browser reported them. */
    transports: text(),
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('passkeys_credential_id_key').on(t.credentialId),
    index('passkeys_user_idx').on(t.userId),
  ],
);

/** The one-time challenge of a passkey registration or sign-in; consumed on first use. */
export const passkeyChallenges = pgTable(
  'passkey_challenges',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** `register` (a signed-in person adds a passkey) or `login`. */
    purpose: text().notNull(),
    challenge: text().notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    consumedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('passkey_challenges_expires_idx').on(t.expiresAt)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type OtpChallenge = typeof otpChallenges.$inferSelect;
