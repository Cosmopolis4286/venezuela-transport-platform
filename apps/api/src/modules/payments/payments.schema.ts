import { sql } from 'drizzle-orm';
import {
  check,
  index,
  boolean,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  PAYMENT_CURRENCIES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  RATE_CURRENCIES,
} from '@vtp/shared-types';
import { bookings } from '../bookings/bookings.schema.js';
import { timestamps, users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import { tourismBookings } from '../tourism/tourism.schema.js';

export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS);
export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES);
export const paymentCurrency = pgEnum('payment_currency', PAYMENT_CURRENCIES);
export const rateCurrency = pgEnum('rate_currency', RATE_CURRENCIES);

/** Units of a currency per US dollar, set by each operator for its own fares. */
export const exchangeRates = pgTable(
  'exchange_rates',
  {
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    currency: rateCurrency().notNull(),
    unitsPerUsd: numeric({ precision: 18, scale: 4 }).notNull(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.currency] })],
);

/** Units of a currency per US dollar, set by platform admins for what the platform sells (packs). */
export const platformExchangeRates = pgTable('platform_exchange_rates', {
  currency: rateCurrency().primaryKey(),
  unitsPerUsd: numeric({ precision: 18, scale: 4 }).notNull(),
  updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
});

/**
 * One attempt to pay a booking, a trip pack or a tourism booking (exactly one) with one method. The amount and rate
 * are frozen at creation.
 */
export const payments = pgTable(
  'payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().references(() => bookings.id, { onDelete: 'restrict' }),
    tripPackId: uuid().references(() => tripPacks.id, { onDelete: 'restrict' }),
    tourismBookingId: uuid().references(() => tourismBookings.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    method: paymentMethod().notNull(),
    status: paymentStatus().notNull().default('pending'),
    amount: numeric({ precision: 14, scale: 2 }).notNull(),
    currency: paymentCurrency().notNull(),
    /** Units of `currency` per unit of the fare currency; null when no conversion was needed. */
    rate: numeric({ precision: 18, scale: 6 }),
    /** Written by the payer in the transfer concept; matches incoming money to this payment. */
    reference: text().notNull(),
    /** The operator that receives the money in its own accounts; null: the platform (ADR-027). */
    collectorOrganizationId: uuid().references(() => organizations.id, { onDelete: 'restrict' }),
    /** Adapter that issued the instructions and confirms the payment (`simulated`, …). */
    provider: text().notNull(),
    instructions: jsonb().$type<{ label: string; value: string }[]>().notNull(),
    /** What the provider reported: its own id and the amount actually received. */
    providerReference: text(),
    receivedAmount: numeric({ precision: 14, scale: 2 }),
    /**
     * What arrived above `amount` when the payment was confirmed (ADR-181). It is not income: the
     * earning is the fare; the excess is credited or returned by finance. Null: nothing extra.
     */
    excessAmount: numeric({ precision: 14, scale: 2 }),
    /** Set when finance sent the excess back to the payer (ADR-191). */
    excessRefundedAt: timestamp({ withTimezone: true }),
    excessRefundReference: text(),
    excessRefundedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp({ withTimezone: true }),
    confirmedAt: timestamp({ withTimezone: true }),
    /** Part of `amount` that goes back after the passenger cancelled; null: all that arrived. */
    refundAmount: numeric({ precision: 14, scale: 2 }),
    /** (manual) What the payer reported: the bank operation number or transaction hash. */
    payerReference: text(),
    reportedAt: timestamp({ withTimezone: true }),
    /** (manual) Who confirmed or rejected it, and why it was rejected. */
    reviewedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    rejectionReason: text(),
    /** Set when platform staff send a `refund_due` payment back (`refunded`). */
    refundedAt: timestamp({ withTimezone: true }),
    refundReference: text(),
    refundedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('payments_reference_key').on(t.reference),
    // One bank transfer cannot pay two things, even if two requests report it at the same time
    // (ADR-181): the check in `PaymentsService.report` is only the friendly message.
    uniqueIndex('payments_operation_number_key')
      .on(t.provider, t.method, sql`lower(${t.payerReference})`)
      .where(
        sql`${t.payerReference} is not null and ${t.status} in ('reported', 'confirmed', 'refund_due')`,
      ),
    // A booking waits for at most one payment at a time. (No new payment starts while one is
    // `reported`: `PaymentsService.create` checks it with the booking locked.)
    uniqueIndex('payments_booking_pending_key')
      .on(t.bookingId)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex('payments_trip_pack_pending_key')
      .on(t.tripPackId)
      .where(sql`${t.status} = 'pending'`),
    uniqueIndex('payments_tourism_booking_pending_key')
      .on(t.tourismBookingId)
      .where(sql`${t.status} = 'pending'`),
    index('payments_tourism_booking_idx').on(t.tourismBookingId),
    index('payments_booking_idx').on(t.bookingId),
    index('payments_trip_pack_idx').on(t.tripPackId),
    check(
      'payments_subject_check',
      sql`(${t.bookingId} is not null)::int + (${t.tripPackId} is not null)::int + (${t.tourismBookingId} is not null)::int = 1`,
    ),
    index('payments_status_idx').on(t.status),
    index('payments_user_idx').on(t.userId),
    // The daily reconciliation reads the payments confirmed in its window.
    index('payments_confirmed_at_idx')
      .on(t.confirmedAt)
      .where(sql`${t.confirmedAt} is not null`),
    // The refund queue of each collector: refunds due and overpayments not yet returned.
    index('payments_refund_queue_idx')
      .on(t.collectorOrganizationId, t.updatedAt)
      .where(
        sql`${t.status} = 'refund_due' or (${t.status} = 'confirmed' and ${t.excessAmount} is not null and ${t.excessRefundedAt} is null)`,
      ),
  ],
);

/**
 * Where the money of one method goes when people verify payments (`manual` provider). One per
 * method for the platform (`organizationId` null) and for each operator that collects itself.
 */
export const paymentAccounts = pgTable(
  'payment_accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
    method: paymentMethod().notNull(),
    fields: jsonb().$type<Record<string, string>>().notNull(),
    active: boolean().notNull().default(true),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    unique('payment_accounts_owner_method_key').on(t.organizationId, t.method).nullsNotDistinct(),
  ],
);

/**
 * A payment method the platform (`organizationId` null) or an organization has blocked or allowed
 * (ADR-103). No row means allowed; a method is out when any row that applies says `enabled = false`.
 */
export const paymentMethodRules = pgTable(
  'payment_method_rules',
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
    method: paymentMethod().notNull(),
    enabled: boolean().notNull(),
    /** The organization's own choice to stop using a method the platform released (ADR-110). */
    disabledByOrganization: boolean().notNull().default(false),
    updatedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    unique('payment_method_rules_owner_method_key')
      .on(t.organizationId, t.method)
      .nullsNotDistinct(),
  ],
);

export type ExchangeRateRow = typeof exchangeRates.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
export type PaymentAccountRow = typeof paymentAccounts.$inferSelect;
