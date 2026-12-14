import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { bookings } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';

export const referralStatus = pgEnum('referral_status', ['pending', 'rewarded']);
export const feeCreditSource = pgEnum('fee_credit_source', ['referred', 'referrer']);

/** The code each passenger shares (ADR-113); made the first time they ask for it. */
export const referralCodes = pgTable(
  'referral_codes',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    code: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('referral_codes_code_idx').on(t.code)],
);

/** Who invited whom. A person has at most one inviter. */
export const referrals = pgTable(
  'referrals',
  {
    id: uuid().primaryKey().defaultRandom(),
    referrerUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referredUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: referralStatus().notNull().default('pending'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** When the invited person's first booking was paid and the inviter earned the waiver. */
    rewardedAt: timestamp({ withTimezone: true }),
    qualifyingBookingId: uuid().references(() => bookings.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('referrals_referred_idx').on(t.referredUserId),
    index('referrals_referrer_idx').on(t.referrerUserId, t.createdAt),
  ],
);

/**
 * A waiver of the platform's service fee on one booking. `usedBookingId` is set when a booking
 * takes it; a booking that expires or is cancelled before payment gives it back.
 */
export const feeCredits = pgTable(
  'fee_credits',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referralId: uuid()
      .notNull()
      .references(() => referrals.id, { onDelete: 'cascade' }),
    source: feeCreditSource().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedBookingId: uuid().references(() => bookings.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('fee_credits_user_idx').on(t.userId, t.expiresAt),
    // One waiver per side of a referral.
    uniqueIndex('fee_credits_referral_source_idx').on(t.referralId, t.source),
  ],
);
