import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  COLLECTION_REQUEST_STATUSES,
  PAYMENT_COLLECTIONS,
  SETTING_KEYS,
  PAYOUT_DIRECTIONS,
  PAYOUT_METHODS,
  DEFAULT_RIDE_CANCELLATION,
  DEFAULT_SUBURBAN_REFUND_TIERS,
  type RefundTier,
  type SaleMethod,
} from '@vtp/shared-types';
import { bookings } from '../bookings/bookings.schema.js';
import { timestamps, users } from '../identity/identity.schema.js';
import { currency, payee } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { paymentMethod } from '../payments/payments.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { tourismBookings } from '../tourism/tourism.schema.js';

export const payoutMethod = pgEnum('payout_method', PAYOUT_METHODS);
export const settlementEntryKind = pgEnum('settlement_entry_kind', [
  'booking',
  'cancellation',
  'ride_cancellation_fee',
  'ride_commission',
  'ride_driver_penalty',
]);
export const payoutStatus = pgEnum('payout_status', ['pending', 'sent']);
export const paymentCollection = pgEnum('payment_collection', PAYMENT_COLLECTIONS);
export const settingKey = pgEnum('setting_key', SETTING_KEYS);
export const payoutDirection = pgEnum('payout_direction', PAYOUT_DIRECTIONS);

/** The platform's defaults, editable by platform admins. A single row (`id = 1`). */
export const platformSettings = pgTable(
  'platform_settings',
  {
    id: integer().primaryKey().default(1),
    /** Percentage, e.g. 8.00. */
    commissionRate: numeric({ precision: 5, scale: 2 }).notNull(),
    refundTiers: jsonb().$type<RefundTier[]>().notNull(),
    /** Suburban routes (ADR-028); operators have no suburban override. */
    suburbanRefundTiers: jsonb()
      .$type<RefundTier[]>()
      .notNull()
      .default([...DEFAULT_SUBURBAN_REFUND_TIERS]),
    /** Cancelling a stretch ride a line took: free for these minutes after it was taken. */
    rideFreeCancelMinutes: smallint().notNull().default(DEFAULT_RIDE_CANCELLATION.freeMinutes),
    /** Later, this percentage of the line's fare, paid on the next ride. */
    rideCancelFeePercent: smallint().notNull().default(DEFAULT_RIDE_CANCELLATION.feePercent),
    /** Commission on independent drivers' rides (ADR-045), and an announced change. */
    independentCommissionRate: numeric({ precision: 5, scale: 2 }).notNull().default('0.00'),
    independentCommissionNextRate: numeric({ precision: 5, scale: 2 }),
    independentCommissionNextFrom: timestamp({ withTimezone: true }),
    /** Platform staff must have two-step verification on to use the API (ADR-369); off for the pilot. */
    staffMfaRequired: boolean().notNull().default(false),
    /** Low-fare detector thresholds (ADR-080). */
    lowFareRatioPercent: smallint().notNull().default(50),
    lowFareMinRides: smallint().notNull().default(5),
    lowFareWindowDays: smallint().notNull().default(30),
    /** The referral program (ADR-113) is off until an administrator turns it on. */
    referralsEnabled: boolean().notNull().default(false),
    /** River transport (boats, ADR-179) is off until an administrator turns it on. */
    riverTransportEnabled: boolean().notNull().default(false),
    /** A payout of at least this much needs a second finance person to approve it (ADR-211). */
    payoutApprovalUsd: numeric({ precision: 12, scale: 2 }).notNull().default('100.00'),
    payoutApprovalVes: numeric({ precision: 14, scale: 2 }).notNull().default('4000.00'),
    /** People besides the one who recorded it: 1 to 3. */
    payoutApprovalsRequired: smallint().notNull().default(1),
    /** What each empty seat a passenger pays for costs, as a % of the fare (ADR-219). */
    emptySeatsPercent: smallint().notNull().default(100),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [check('platform_settings_single_row', sql`${t.id} = 1`)],
);

/** What one operator agreed with the platform; null fields use the platform's defaults. */
export const organizationPolicies = pgTable('organization_policies', {
  organizationId: uuid()
    .primaryKey()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  commissionRate: numeric({ precision: 5, scale: 2 }),
  refundTiers: jsonb().$type<RefundTier[]>(),
  /** Null: the platform collects (ADR-027). */
  paymentCollection: paymentCollection(),
  /** Its departures accept trip packs; the platform pays it its fare per trip used (ADR-028). */
  acceptsTripPacks: boolean().notNull().default(false),
  updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const collectionRequestStatus = pgEnum(
  'collection_request_status',
  COLLECTION_REQUEST_STATUSES,
);

/**
 * An organization asking to collect passengers' payments in its own accounts (ADR-192). One at a
 * time per organization; an administrator approves (which switches `organization_policies`) or
 * rejects with a reason.
 */
export const paymentCollectionRequests = pgTable(
  'payment_collection_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    requestedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    note: text().notNull(),
    status: collectionRequestStatus().notNull().default('pending'),
    decisionNote: text(),
    decidedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // At most one request waiting per organization.
    uniqueIndex('payment_collection_requests_pending_idx')
      .on(t.organizationId)
      .where(sql`${t.status} = 'pending'`),
    index('payment_collection_requests_org_idx').on(t.organizationId, t.createdAt),
  ],
);

/**
 * What one paid booking earned its operator, written in the same transaction that confirms the
 * booking. Amounts are in the fare currency and never change; a future refund adds its own entry.
 * A taxi or motorcycle ride paid with a trip pack earns too (`taxi_ride_id`, ADR-028).
 */
export const settlementEntries = pgTable(
  'settlement_entries',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    /** Exactly one of the three is set. */
    bookingId: uuid().references(() => bookings.id, { onDelete: 'restrict' }),
    taxiRideId: uuid().references(() => taxiRides.id, { onDelete: 'restrict' }),
    /** A tourism booking the platform sold for an operator (ADR-261). */
    tourismBookingId: uuid().references(() => tourismBookings.id, { onDelete: 'restrict' }),
    /**
     * `booking` when it was paid; `cancellation` (negative amounts) when the passenger cancelled;
     * `ride_cancellation_fee` for a late-cancelled ride (its `taxi_ride_id`): earned by the line
     * that went out and, when another line collected it in cash, owed by that line.
     */
    kind: settlementEntryKind().notNull().default('booking'),
    /** Who received the passenger's money: with `operator`, the operator owes the commission. */
    collectedBy: paymentCollection().notNull().default('platform'),
    /**
     * Who earns `earned` (ADR-030): the organization, or the driver of the booking's trip (found
     * through the trip, so a driver assigned after the sale still gets it).
     */
    payee: payee().notNull().default('organization'),
    seats: integer().notNull(),
    currency: currency().notNull(),
    gross: numeric({ precision: 12, scale: 2 }).notNull(),
    commissionRate: numeric({ precision: 5, scale: 2 }).notNull(),
    commission: numeric({ precision: 12, scale: 2 }).notNull(),
    earned: numeric({ precision: 12, scale: 2 }).notNull(),
    /**
     * How it was paid (ADR-194): a payment method, `cash` or `trip_pack`; null before it was kept
     * and for rides.
     */
    paymentMethod: text().$type<SaleMethod>(),
    /**
     * Bolívares per dollar (BCV) when the entry was written, filled by the database from
     * `bcv_rates` when not given; a cancellation keeps its sale's rate. Null: no rate on record.
     */
    vesPerUsd: numeric({ precision: 18, scale: 6 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A booking is earned once, even if a provider reports the money twice, and cancelled once.
    uniqueIndex('settlement_entries_booking_kind_key').on(t.bookingId, t.kind),
    // A cancellation fee may have two entries: the line that earns it and the one that collected it.
    uniqueIndex('settlement_entries_taxi_ride_kind_org_key').on(
      t.taxiRideId,
      t.kind,
      t.organizationId,
    ),
    uniqueIndex('settlement_entries_tourism_kind_key').on(t.tourismBookingId, t.kind),
    check(
      'settlement_entries_subject_check',
      sql`(case when ${t.bookingId} is null then 0 else 1 end) + (case when ${t.taxiRideId} is null then 0 else 1 end) + (case when ${t.tourismBookingId} is null then 0 else 1 end) = 1`,
    ),
    index('settlement_entries_organization_idx').on(t.organizationId, t.createdAt),
    // The daily reconciliation reads the booking earnings of its window.
    index('settlement_entries_booking_created_idx')
      .on(t.createdAt)
      .where(sql`${t.kind} = 'booking'`),
  ],
);

/** Money the platform sent to an operator. Mistakes are voided, never edited or deleted. */
export const payouts = pgTable(
  'payouts',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    /** `from_operator`: the operator paid the platform its commission. */
    direction: payoutDirection().notNull().default('to_operator'),
    /** Set when the platform paid one of the organization's drivers (ADR-030). */
    driverUserId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    currency: currency().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    method: payoutMethod().notNull(),
    reference: text().notNull(),
    note: text(),
    /** Part of `amount` kept to repay the driver's advance: the transfer is the rest (ADR-311). */
    advanceDeduction: numeric({ precision: 12, scale: 2 }).notNull().default('0.00'),
    /** Weekly automatic payouts to drivers (ADR-045) start `pending` until transferred. */
    status: payoutStatus().notNull().default('sent'),
    /** The week of the automatic run that created it (`2026-W47`); null for manual ones. */
    runWeek: text(),
    sentAt: timestamp({ withTimezone: true }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    voidedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    voidedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** Second approval (ADR-211): 0 = not needed; else how many other people must approve. */
    approvalsNeeded: smallint().notNull().default(0),
    approvedBy: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** A request to void it, until enough other people approve (then `voidedAt` is set). */
    voidRequestedAt: timestamp({ withTimezone: true }),
    voidRequestedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    voidRequestReason: text(),
    voidApprovalsNeeded: smallint().notNull().default(0),
    voidApprovedBy: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('payouts_organization_idx').on(t.organizationId, t.createdAt),
    // One automatic payout per driver, line, currency and week, even with several API instances.
    uniqueIndex('payouts_run_week_key')
      .on(t.runWeek, t.organizationId, t.driverUserId, t.currency)
      .where(sql`${t.runWeek} is not null`),
  ],
);

/** Where each driver wants to be paid (ADR-030); entered by the driver in the transport app. */
export const driverPayoutAccounts = pgTable('driver_payout_accounts', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  method: payoutMethod().notNull(),
  bank: text().notNull(),
  account: text().notNull(),
  holderId: text().notNull(),
  holderName: text().notNull(),
  ...timestamps,
});

/**
 * A commission debt payment an independent driver reported (ADR-046), until finance confirms it
 * (then `payout_id` is the collection recorded) or rejects it. One waiting per driver, line and
 * currency.
 */
export const driverDebtReports = pgTable(
  'driver_debt_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    currency: currency().notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    method: paymentMethod().notNull(),
    reference: text().notNull(),
    status: text({ enum: ['reported', 'confirmed', 'rejected'] })
      .notNull()
      .default('reported'),
    rejectionReason: text(),
    /** The photo or PDF of the transfer the driver attached (ADR-162), kept as a fiscal record. */
    receiptKey: text(),
    receiptContentType: text(),
    payoutId: uuid().references(() => payouts.id, { onDelete: 'set null' }),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('driver_debt_reports_waiting_key')
      .on(t.userId, t.organizationId, t.currency)
      .where(sql`${t.status} = 'reported'`),
  ],
);

export type DriverDebtReportRow = typeof driverDebtReports.$inferSelect;
export type SettlementEntryRow = typeof settlementEntries.$inferSelect;
export type PayoutRow = typeof payouts.$inferSelect;

/**
 * Every change to a commission or refund setting (ADR-066), append-only: what it was, what it is,
 * who changed it, why and from when. The settings tables keep only the current value.
 */
export const settingsChanges = pgTable(
  'settings_changes',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Null: the platform defaults; set: one operator's own agreement. */
    organizationId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
    key: settingKey().notNull(),
    /** JSON text (`"7.50"`, `[{…}]`): jsonb would turn a string back into a number on read. */
    fromValue: text(),
    toValue: text(),
    reason: text(),
    effectiveFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
    changedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('settings_changes_created_idx').on(t.createdAt),
    index('settings_changes_org_idx').on(t.organizationId, t.createdAt),
  ],
);

/**
 * A commission or refund change set to start later (ADR-068). It is applied by
 * `applyDueSettings` the first time anything needs the policy after `effectiveFrom` (and by a
 * periodic job), which writes the new value, a `settings_changes` line, and marks it `appliedAt`.
 */
export const scheduledSettings = pgTable(
  'scheduled_settings',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Null: the platform defaults; set: one operator's own agreement. */
    organizationId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
    key: settingKey().notNull(),
    /** JSON text; null on an operator's row means "back to the platform's value". */
    value: text(),
    reason: text(),
    effectiveFrom: timestamp({ withTimezone: true }).notNull(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    appliedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('scheduled_settings_pending_idx')
      .on(t.effectiveFrom)
      .where(sql`${t.appliedAt} is null and ${t.cancelledAt} is null`),
  ],
);
