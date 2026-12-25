import { randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_METHOD_CURRENCY,
  PAYMENT_METHODS,
  PLATFORM_RATE_MAX_HOURS,
  PLATFORM_ROLES,
  platformRoleHasPermission,
  RATE_MAX_CHANGE_PERCENT,
  rolesWith,
  REFERRAL_CREDIT_DAYS,
  MAX_REVIEW_HOLDS_PER_USER,
  PAYMENT_REVIEW_HOLD_HOURS,
  longDate,
  paymentAccountProblem,
  toNetworkIso,
  type Booking,
  type ExchangeRate,
  type Payment,
  type PaymentAccount,
  type PaymentAccountInput,
  type PaymentCollectionGaps,
  type PaymentCurrency,
  type PaymentMethod,
  type PaymentOption,
  type PaymentReview,
  type RateCurrency,
  type ReplaceExchangeRatesRequest,
  type TourismBooking,
  type TripPack,
  type Currency,
} from '@vtp/shared-types';
import { and, asc, count, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { BcvRatesService } from '../bcv-rates/bcv-rates.service.js';
import { BrlRatesService } from '../brl-rates/brl-rates.service.js';
import { withOfficialRates } from './official-rates.js';
import { bookings, trips, type BookingRow } from '../bookings/bookings.schema.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { expireHolds } from '../bookings/occupancy.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { recordChanges } from '../history/history.js';
import { holdMinutesFor } from '../network/hold-time.js';
import { routes } from '../network/network.schema.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { departureText } from '../notifications/format.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { draftFeeInvoice } from '../fiscal/fiscal-ledger.js';
import { TourismBookingsService } from '../tourism/tourism-bookings.service.js';
import { tourismBookings } from '../tourism/tourism.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import { ReferralsService } from '../referrals/referrals.service.js';
import { TripPacksService } from '../trip-packs/trip-packs.service.js';
import { policyFor, recordEarning } from '../settlements/ledger.js';
import { organizationPolicies } from '../settlements/settlements.schema.js';
import { PaymentMethodRulesService } from './method-rules.service.js';
import { compareAmounts, convert, subtractAmounts, toScaled } from './money.js';
import { accountOwner, PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';
import { toPayment } from './payment-view.js';
import {
  exchangeRates,
  paymentAccounts,
  platformExchangeRates,
  payments,
  type PaymentAccountRow,
  type PaymentRow,
} from './payments.schema.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const conflict = ApiException.conflict;

/** Rejected payment reports one person may have per day before waiting (ADR-207). */
const MAX_REJECTED_REPORTS_PER_DAY = 5;
const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

const uniqueViolation = (error: unknown): string | undefined => {
  const cause = (error as { cause?: { code?: string; constraint?: string } }).cause ?? error;
  const pg = cause as { code?: string; constraint?: string };
  return pg.code === '23505' ? (pg.constraint ?? 'unique') : undefined;
};

/** Money reported by a provider for one payment reference. */
export interface IncomingPayment {
  provider: string;
  reference: string;
  amount: string;
  currency: PaymentCurrency;
  providerReference: string;
}

/** Platform roles that handle the money: they hear about changes to where it is collected. */
const financeRoles = () =>
  PLATFORM_ROLES.filter((role) => platformRoleHasPermission(role, 'finance.manage'));

/** What changed, currency by currency, between the saved rates and the ones sent. */
function rateDeltas(
  before: { currency: string; unitsPerUsd: string }[],
  sent: { currency: string; unitsPerUsd: string }[],
) {
  const was = new Map(before.map((r) => [r.currency, Number(r.unitsPerUsd)]));
  const now = new Map(sent.map((r) => [r.currency, Number(r.unitsPerUsd)]));
  return [...new Set([...was.keys(), ...now.keys()])].map((currency) => ({
    key: currency,
    from: was.get(currency) ?? null,
    to: now.get(currency) ?? null,
  }));
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly notifications: NotificationsService,
    private readonly packs: TripPacksService,
    private readonly tourism: TourismBookingsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider | null,
    private readonly bcv: BcvRatesService,
    private readonly brl: BrlRatesService,
    private readonly methodRules: PaymentMethodRulesService,
    private readonly referrals: ReferralsService,
  ) {}

  // --- Exchange rates (operators) ------------------------------------------------------------

  async rates(organizationId: string): Promise<ExchangeRate[]> {
    const rows = await this.database.db
      .select()
      .from(exchangeRates)
      .where(eq(exchangeRates.organizationId, organizationId))
      .orderBy(exchangeRates.currency);
    return rows.map((r) => ({
      currency: r.currency,
      unitsPerUsd: r.unitsPerUsd,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async replaceRates(
    access: OrganizationAccess,
    input: ReplaceExchangeRatesRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<ExchangeRate[]> {
    assertRates(input);
    const organizationId = access.organization.id;
    await this.database.db.transaction(async (tx) => {
      const before = await tx
        .select()
        .from(exchangeRates)
        .where(eq(exchangeRates.organizationId, organizationId));
      assertRateJump(before, input.rates);
      await recordChanges(tx, {
        entity: 'exchange_rate',
        organizationId,
        userId: auth.user.id,
        changes: rateDeltas(before, input.rates),
      });
      await tx.delete(exchangeRates).where(eq(exchangeRates.organizationId, organizationId));
      if (input.rates.length) {
        await tx.insert(exchangeRates).values(
          input.rates.map((r) => ({
            organizationId,
            currency: r.currency,
            unitsPerUsd: r.unitsPerUsd,
            updatedByUserId: auth.user.id,
          })),
        );
      }
    });
    await this.audit.record({
      action: 'exchange_rates.replaced',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: Object.fromEntries(input.rates.map((r) => [r.currency, r.unitsPerUsd])),
    });
    this.tellMoneySetting(organizationId, 'las tasas de cambio', auth);
    return this.rates(organizationId);
  }

  /** The platform's own rates, for what it sells (trip packs). */
  async platformRates(): Promise<ExchangeRate[]> {
    const rows = await this.database.db
      .select()
      .from(platformExchangeRates)
      .orderBy(platformExchangeRates.currency);
    return rows.map((r) => ({
      currency: r.currency,
      unitsPerUsd: r.unitsPerUsd,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async replacePlatformRates(
    input: ReplaceExchangeRatesRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<ExchangeRate[]> {
    assertRates(input);
    await this.database.db.transaction(async (tx) => {
      const before = await tx.select().from(platformExchangeRates);
      assertRateJump(before, input.rates);
      await recordChanges(tx, {
        entity: 'platform_exchange_rate',
        userId: auth.user.id,
        changes: rateDeltas(before, input.rates),
      });
      await tx.delete(platformExchangeRates);
      if (input.rates.length) {
        await tx.insert(platformExchangeRates).values(
          input.rates.map((r) => ({
            currency: r.currency,
            unitsPerUsd: r.unitsPerUsd,
            updatedByUserId: auth.user.id,
          })),
        );
      }
    });
    await this.audit.record({
      action: 'platform_exchange_rates.replaced',
      actorUserId: auth.user.id,
      ip: meta.ip,
      metadata: Object.fromEntries(input.rates.map((r) => [r.currency, r.unitsPerUsd])),
    });
    this.tellMoneySetting(null, 'las tasas de cambio de la plataforma', auth);
    return this.platformRates();
  }

  // --- Paying a booking (passengers) ---------------------------------------------------------

  /** Methods the passenger can use now for a held booking, with converted amounts. */
  async options(auth: Authenticated, bookingId: string): Promise<PaymentOption[]> {
    const { booking, organizationId } = await this.requireHeld(auth.user.id, bookingId);
    return this.optionsFor(booking, organizationId, await this.collectorFor(organizationId));
  }

  /** Starts paying with one method; a pending payment with another method is replaced. */
  async create(
    auth: Authenticated,
    bookingId: string,
    method: PaymentMethod,
    meta: RequestMeta,
  ): Promise<Payment> {
    const { booking, organizationId } = await this.requireHeld(auth.user.id, bookingId);
    const collector = await this.collectorFor(organizationId);
    const option = (await this.optionsFor(booking, organizationId, collector)).find(
      (o) => o.method === method,
    );
    const unavailable = () =>
      conflict(
        'This payment method is not available for this booking',
        'PAYMENT_METHOD_UNAVAILABLE',
      );
    const provider = this.provider;
    if (!option || !provider) throw unavailable();

    let payment: PaymentRow | undefined;
    for (let attempt = 0; !payment && attempt < 3; attempt++) {
      const reference = `${booking.code}-${randomCode(2)}`;
      const instructions = await provider.instructions({
        method,
        amount: option.amount,
        currency: option.currency,
        reference,
        collector,
      });
      if (!instructions) throw unavailable();
      try {
        payment = await this.database.db.transaction(async (tx) => {
          // Lock the booking so two requests cannot both leave a pending payment.
          const [locked] = await tx
            .select({ status: bookings.status })
            .from(bookings)
            .where(eq(bookings.id, booking.id))
            .for('update');
          if (locked?.status !== 'held')
            throw conflict(
              'This booking is no longer waiting for payment',
              'BOOKING_NOT_AWAITING_PAYMENT',
            );
          const [underReview] = await tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'reported')));
          if (underReview)
            throw conflict('A reported payment is being verified', 'PAYMENT_UNDER_REVIEW');
          await tx
            .update(payments)
            .set({ status: 'cancelled' })
            .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
          const [row] = await tx
            .insert(payments)
            .values({
              bookingId: booking.id,
              userId: auth.user.id,
              method,
              amount: option.amount,
              currency: option.currency,
              rate: option.rate,
              reference,
              collectorOrganizationId: collector,
              provider: provider.name,
              instructions,
              expiresAt: booking.expiresAt,
            })
            .returning();
          return row!;
        });
      } catch (error) {
        if (uniqueViolation(error) !== 'payments_reference_key') throw error;
      }
    }
    if (!payment) throw new Error('Could not generate a unique payment reference');
    await this.audit.record({
      action: 'payment.created',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: payment.id,
      ip: meta.ip,
      metadata: {
        bookingId: booking.id,
        method,
        amount: payment.amount,
        currency: payment.currency,
      },
    });
    return toPayment(payment);
  }

  // --- Paying a trip pack (passengers) -----------------------------------------------------

  /** Methods the passenger can use now for a pack waiting for its payment. */
  async packOptions(auth: Authenticated, packId: string): Promise<PaymentOption[]> {
    const pack = await this.requirePendingPack(auth.user.id, packId);
    return this.packOptionsFor(pack);
  }

  /** Starts paying a pack with one method; always into the platform's accounts (ADR-028). */
  async createForPack(
    auth: Authenticated,
    packId: string,
    method: PaymentMethod,
    meta: RequestMeta,
  ): Promise<Payment> {
    const pack = await this.requirePendingPack(auth.user.id, packId);
    const option = (await this.packOptionsFor(pack)).find((o) => o.method === method);
    const provider = this.provider;
    const unavailable = () =>
      conflict(
        'This payment method is not available for this trip pack',
        'PAYMENT_METHOD_UNAVAILABLE',
      );
    if (!option || !provider) throw unavailable();
    let payment: PaymentRow | undefined;
    for (let attempt = 0; !payment && attempt < 3; attempt++) {
      const reference = `${pack.code}-${randomCode(2)}`;
      const instructions = await provider.instructions({
        method,
        amount: option.amount,
        currency: option.currency,
        reference,
        collector: null,
      });
      if (!instructions) throw unavailable();
      try {
        payment = await this.database.db.transaction(async (tx) => {
          const locked = await this.packs.lockPending(tx, pack.id);
          if (!locked) {
            throw conflict(
              'This trip pack is no longer waiting for payment',
              'TRIP_PACK_NOT_AWAITING_PAYMENT',
            );
          }
          const [underReview] = await tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.tripPackId, pack.id), eq(payments.status, 'reported')));
          if (underReview)
            throw conflict('A reported payment is being verified', 'PAYMENT_UNDER_REVIEW');
          await tx
            .update(payments)
            .set({ status: 'cancelled' })
            .where(and(eq(payments.tripPackId, pack.id), eq(payments.status, 'pending')));
          const [row] = await tx
            .insert(payments)
            .values({
              tripPackId: pack.id,
              userId: auth.user.id,
              method,
              amount: option.amount,
              currency: option.currency,
              rate: option.rate,
              reference,
              collectorOrganizationId: null,
              provider: provider.name,
              instructions,
              expiresAt: locked.paymentDueAt,
            })
            .returning();
          return row!;
        });
      } catch (error) {
        if (uniqueViolation(error) !== 'payments_reference_key') throw error;
      }
    }
    if (!payment) throw new Error('Could not generate a unique payment reference');
    await this.audit.record({
      action: 'payment.created',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: payment.id,
      ip: meta.ip,
      metadata: {
        tripPackId: pack.id,
        method,
        amount: payment.amount,
        currency: payment.currency,
      },
    });
    return toPayment(payment);
  }

  // --- Paying a tourism booking (ADR-262) ----------------------------------------------------

  /** Methods the traveler can use now for a tourism booking waiting for its payment. */
  async tourismOptions(auth: Authenticated, id: string): Promise<PaymentOption[]> {
    const booking = await this.requirePendingTourism(auth.user.id, id);
    return this.packOptionsFor({ price: booking.total, currency: booking.currency });
  }

  /** Starts paying a tourism booking with one method; always into the platform's accounts. */
  async createForTourism(
    auth: Authenticated,
    id: string,
    method: PaymentMethod,
    meta: RequestMeta,
  ): Promise<Payment> {
    const booking = await this.requirePendingTourism(auth.user.id, id);
    const option = (
      await this.packOptionsFor({ price: booking.total, currency: booking.currency })
    ).find((o) => o.method === method);
    const provider = this.provider;
    const unavailable = () =>
      conflict(
        'This payment method is not available for this booking',
        'PAYMENT_METHOD_UNAVAILABLE',
      );
    if (!option || !provider) throw unavailable();
    let payment: PaymentRow | undefined;
    for (let attempt = 0; !payment && attempt < 3; attempt++) {
      const reference = `${booking.code}-${randomCode(2)}`;
      const instructions = await provider.instructions({
        method,
        amount: option.amount,
        currency: option.currency,
        reference,
        collector: null,
      });
      if (!instructions) throw unavailable();
      try {
        payment = await this.database.db.transaction(async (tx) => {
          const locked = await this.tourism.lockPending(tx, booking.id);
          if (!locked) {
            throw conflict(
              'This booking is no longer waiting for payment',
              'TOURISM_BOOKING_NOT_AWAITING_PAYMENT',
            );
          }
          const [underReview] = await tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.tourismBookingId, booking.id), eq(payments.status, 'reported')));
          if (underReview)
            throw conflict('A reported payment is being verified', 'PAYMENT_UNDER_REVIEW');
          await tx
            .update(payments)
            .set({ status: 'cancelled' })
            .where(and(eq(payments.tourismBookingId, booking.id), eq(payments.status, 'pending')));
          const [row] = await tx
            .insert(payments)
            .values({
              tourismBookingId: booking.id,
              userId: auth.user.id,
              method,
              amount: option.amount,
              currency: option.currency,
              rate: option.rate,
              reference,
              collectorOrganizationId: null,
              provider: provider.name,
              instructions,
              expiresAt: locked.paymentDueAt,
            })
            .returning();
          return row!;
        });
      } catch (error) {
        if (uniqueViolation(error) !== 'payments_reference_key') throw error;
      }
    }
    if (!payment) throw new Error('Could not generate a unique payment reference');
    await this.audit.record({
      action: 'payment.created',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: payment.id,
      ip: meta.ip,
      metadata: {
        tourismBookingId: booking.id,
        method,
        amount: payment.amount,
        currency: payment.currency,
      },
    });
    return toPayment(payment);
  }

  private async requirePendingTourism(userId: string, id: string) {
    const booking = await this.tourism.getMine(userId, id);
    if (booking.status !== 'pending_payment') {
      throw conflict(
        'This booking is no longer waiting for payment',
        'TOURISM_BOOKING_NOT_AWAITING_PAYMENT',
      );
    }
    return booking;
  }

  /** What a payment pays, as the passenger sees it after acting on the payment. */
  private paid(userId: string, payment: PaymentRow): Promise<Booking | TripPack | TourismBooking> {
    if (payment.tourismBookingId) return this.tourism.getMine(userId, payment.tourismBookingId);
    return payment.tripPackId
      ? this.packs.getMine(userId, payment.tripPackId)
      : this.bookings.getMine(userId, payment.bookingId!);
  }

  private async requirePendingPack(userId: string, packId: string) {
    const pack = await this.packs.getMine(userId, packId);
    if (pack.status !== 'pending_payment') {
      throw conflict(
        'This trip pack is no longer waiting for payment',
        'TRIP_PACK_NOT_AWAITING_PAYMENT',
      );
    }
    return pack;
  }

  /** Development only: the simulated provider reports the money as received. */
  async simulate(
    auth: Authenticated,
    paymentId: string,
    amount: string | undefined,
  ): Promise<Booking | TripPack | TourismBooking> {
    const [payment] = await this.database.db
      .select()
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.userId, auth.user.id)));
    if (!payment || payment.provider !== 'simulated') throw notFound('Payment not found');
    await this.receive({
      provider: 'simulated',
      reference: payment.reference,
      amount: amount ?? payment.amount,
      currency: payment.currency,
      providerReference: `SIM-${randomCode(10)}`,
    });
    return this.paid(auth.user.id, payment);
  }

  /**
   * Called by a provider adapter when money arrives. Confirms the booking while it is still held
   * (even a few seconds after its hold ran out, as long as nobody took the seats); otherwise, or
   * when the amount or currency is wrong, the payment is marked for refund. Idempotent.
   */
  async receive(incoming: IncomingPayment): Promise<PaymentRow> {
    const result = await this.database.db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(
          and(eq(payments.provider, incoming.provider), eq(payments.reference, incoming.reference)),
        )
        .for('update');
      if (!payment) throw notFound('No payment with this reference');
      const open = payment.status === 'pending' || payment.status === 'reported';
      if (!open && payment.status !== 'cancelled') {
        return { payment, outcome: 'duplicate' as const };
      }
      const received = {
        providerReference: incoming.providerReference,
        receivedAmount: incoming.amount,
      };
      const enough =
        incoming.currency === payment.currency &&
        compareAmounts(incoming.amount, payment.amount) >= 0;
      if (open && enough) {
        // A trip pack becomes usable; a booking is confirmed and earns its operator (packs earn
        // when each trip is used, ADR-035).
        const done = payment.tourismBookingId
          ? Boolean(await this.tourism.confirm(tx, payment.tourismBookingId))
          : payment.tripPackId
            ? Boolean(await this.packs.activate(tx, payment.tripPackId))
            : await this.bookings.confirmHeld(tx, payment.bookingId!);
        if (done) {
          if (payment.bookingId) {
            await recordEarning(
              tx,
              payment.bookingId,
              payment.collectorOrganizationId ? 'operator' : 'platform',
              payment.method,
            );
            await draftFeeInvoice(tx, payment.bookingId);
          }
          const [row] = await tx
            .update(payments)
            .set({
              ...received,
              status: 'confirmed',
              confirmedAt: new Date(),
              excessAmount:
                compareAmounts(incoming.amount, payment.amount) > 0
                  ? subtractAmounts(incoming.amount, payment.amount)
                  : null,
            })
            .where(eq(payments.id, payment.id))
            .returning();
          await tx
            .update(payments)
            .set({ status: 'cancelled' })
            .where(
              and(
                sameSubject(payment),
                eq(payments.status, 'pending'),
                ne(payments.id, payment.id),
              ),
            );
          return { payment: row!, outcome: 'confirmed' as const };
        }
      }
      const [row] = await tx
        .update(payments)
        .set({ ...received, status: 'refund_due' })
        .where(eq(payments.id, payment.id))
        .returning();
      return { payment: row!, outcome: 'refund_due' as const };
    });
    if (result.outcome !== 'duplicate') {
      await this.audit.record({
        action: result.outcome === 'confirmed' ? 'payment.confirmed' : 'payment.refund_due',
        targetType: 'payment',
        targetId: result.payment.id,
        metadata: {
          bookingId: result.payment.bookingId,
          tripPackId: result.payment.tripPackId,
          tourismBookingId: result.payment.tourismBookingId,
          provider: incoming.provider,
          providerReference: incoming.providerReference,
          amount: incoming.amount,
          currency: incoming.currency,
          ...(result.payment.excessAmount ? { excessAmount: result.payment.excessAmount } : {}),
        },
      });
    }
    if (result.outcome === 'confirmed' && result.payment.bookingId) {
      const bookingId = result.payment.bookingId;
      this.notifications.later(async () => {
        const referrer = await this.referrals.rewardedBy(bookingId);
        if (!referrer) return null;
        return {
          kind: 'referral_reward',
          userIds: [referrer],
          app: 'passenger',
          text: (m) => m.referralReward(REFERRAL_CREDIT_DAYS),
        };
      });
    }
    if (result.outcome === 'confirmed' && result.payment.tourismBookingId) {
      const tourismId = result.payment.tourismBookingId;
      this.notifications.later(async () => {
        const row = await this.tourism.row(this.database.db, tourismId);
        if (!row) return null;
        const what = await this.tourism.describe(row);
        return {
          kind: 'tourism_confirmed',
          userIds: [row.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'tourismBookingId', id: tourismId },
          text: (m) => m.tourismConfirmed(row.code, what),
        };
      });
    }
    if (result.outcome === 'confirmed' && result.payment.tripPackId) {
      const packId = result.payment.tripPackId;
      this.notifications.later(async () => {
        const pack = await this.packs.row(this.database.db, packId);
        if (!pack?.expiresAt) return null;
        const stretch = await this.packs.stretch(pack);
        return {
          kind: 'trip_pack_activated',
          userIds: [pack.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'tripPackId', id: packId },
          text: (m, locale) =>
            m.tripPackActivated(
              pack.code,
              pack.trips,
              stretch,
              longDate(toNetworkIso(pack.expiresAt!), locale),
            ),
        };
      });
    }
    if (result.outcome === 'confirmed' && result.payment.bookingId) {
      const bookingId = result.payment.bookingId;
      this.notifications.later(async () => {
        const booking = await this.notifications.booking(bookingId);
        return {
          kind: 'payment_confirmed',
          userIds: [booking.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'bookingId', id: bookingId },
          text: (m, locale) =>
            m.paymentConfirmed(
              booking.code,
              booking.route,
              departureText(booking.departsAt, locale),
            ),
        };
      });
    }
    return result.payment;
  }

  get simulatorEnabled(): boolean {
    return this.config.get('PAYMENT_PROVIDER') === 'simulated';
  }

  // --- Manual payments (ADR-027) -------------------------------------------------------------

  /**
   * "I paid": the payer gives the operation number of a manual payment. The seats stay held
   * while staff verify it. A payment voided because the hold ran out can still be reported: if
   * the money arrived, it is refunded.
   */
  async report(
    auth: Authenticated,
    paymentId: string,
    operationNumber: string,
    meta: RequestMeta,
  ): Promise<Booking | TripPack | TourismBooking> {
    await expireHolds(this.database.db, { userId: auth.user.id });
    await this.packs.sweep();
    await this.tourism.sweep();
    await this.voidStale(auth.user.id);
    const payment = await this.database.db
      .transaction(async (tx) => {
        const [row] = await tx
          .select({
            payment: payments,
            booking: bookings,
            pack: tripPacks,
            tourism: tourismBookings,
          })
          .from(payments)
          .leftJoin(bookings, eq(bookings.id, payments.bookingId))
          .leftJoin(tripPacks, eq(tripPacks.id, payments.tripPackId))
          .leftJoin(tourismBookings, eq(tourismBookings.id, payments.tourismBookingId))
          .where(and(eq(payments.id, paymentId), eq(payments.userId, auth.user.id)))
          .for('update', { of: payments });
        if (!row || row.payment.provider !== 'manual') throw notFound('Payment not found');
        // Something no longer waiting for money can still be reported: if it arrived, it is refunded.
        const waiting = row.booking
          ? row.booking.status === 'held'
          : row.tourism
            ? row.tourism.status === 'pending_payment'
            : row.pack?.status === 'pending_payment';
        const expired = row.payment.status === 'cancelled' && !waiting;
        if (row.payment.status !== 'pending' && !expired) {
          throw conflict('This payment can no longer be reported', 'PAYMENT_NOT_REPORTABLE');
        }
        // Staff lose time with every made-up operation number: after a few rejected reports in a
        // day the person waits (ADR-207).
        const [rejected] = await tx
          .select({ total: count() })
          .from(payments)
          .where(
            and(
              eq(payments.userId, auth.user.id),
              eq(payments.status, 'rejected'),
              gt(payments.reportedAt, new Date(Date.now() - 86_400_000)),
            ),
          );
        if ((rejected?.total ?? 0) >= MAX_REJECTED_REPORTS_PER_DAY) {
          throw new ApiException(
            'RATE_LIMITED',
            'Too many payment reports were rejected today, try again tomorrow',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        // One bank transfer cannot pay two things: the same operation number is refused if another
        // payment already reported or had it confirmed.
        const [used] = await tx
          .select({ id: payments.id })
          .from(payments)
          .where(
            and(
              eq(payments.provider, 'manual'),
              eq(payments.method, row.payment.method),
              sql`lower(${payments.payerReference}) = lower(${operationNumber.trim()})`,
              inArray(payments.status, ['reported', 'confirmed', 'refund_due']),
              ne(payments.id, paymentId),
            ),
          )
          .limit(1);
        if (used) throw conflict('That operation number was already used', 'OPERATION_NUMBER_USED');
        // The seats stay held for the review only while the person has few bookings under review
        // (ADR-166): a made-up operation number cannot keep many seats off sale for hours.
        const [reviewing] = row.booking
          ? await tx
              .select({ underReview: count() })
              .from(bookings)
              .innerJoin(payments, eq(payments.bookingId, bookings.id))
              .where(
                and(
                  eq(bookings.userId, auth.user.id),
                  eq(bookings.status, 'held'),
                  gt(bookings.expiresAt, sql`now()`),
                  eq(payments.status, 'reported'),
                  ne(bookings.id, row.booking.id),
                ),
              )
          : [];
        const underReview = reviewing?.underReview ?? 0;
        if (row.booking?.status === 'held' && underReview < MAX_REVIEW_HOLDS_PER_USER) {
          const review = new Date(
            Math.min(
              Date.now() + PAYMENT_REVIEW_HOLD_HOURS * 3_600_000,
              row.booking.departsAt.getTime(),
            ),
          );
          if (!row.booking.expiresAt || review > row.booking.expiresAt) {
            await tx
              .update(bookings)
              .set({ expiresAt: review })
              .where(eq(bookings.id, row.booking.id));
          }
        }
        // A tourism booking keeps its seats while staff verify the payment.
        if (row.tourism?.status === 'pending_payment') {
          await this.tourism.extendPayment(tx, row.tourism.id);
        }
        const [updated] = await tx
          .update(payments)
          .set({
            status: 'reported',
            payerReference: operationNumber.trim(),
            reportedAt: new Date(),
            expiresAt: null,
          })
          .where(eq(payments.id, paymentId))
          .returning();
        return updated!;
      })
      .catch((error: unknown) => {
        // Two requests reporting the same operation number at once: the index lets only one win.
        if (uniqueViolation(error) === 'payments_operation_number_key') {
          throw conflict('That operation number was already used', 'OPERATION_NUMBER_USED');
        }
        throw error;
      });
    await this.audit.record({
      action: 'payment.reported',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: payment.id,
      ip: meta.ip,
      metadata: {
        bookingId: payment.bookingId,
        tripPackId: payment.tripPackId,
        tourismBookingId: payment.tourismBookingId,
        operationNumber: payment.payerReference,
      },
    });
    return this.paid(auth.user.id, payment);
  }

  /** Reported payments waiting for whoever collects (an operator id, or null), oldest first. */
  async reviewQueue(collector: string | null): Promise<PaymentReview[]> {
    const rows = await this.database.db
      .select({
        payment: payments,
        booking: bookings,
        pack: tripPacks,
        tourism: tourismBookings,
        route: routes.name,
        operator: {
          id: organizations.id,
          legal: organizations.legalName,
          trade: organizations.tradeName,
        },
        payer: {
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          phone: users.phone,
        },
      })
      .from(payments)
      .leftJoin(bookings, eq(bookings.id, payments.bookingId))
      .leftJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(organizations, eq(organizations.id, trips.organizationId))
      .leftJoin(tripPacks, eq(tripPacks.id, payments.tripPackId))
      .leftJoin(tourismBookings, eq(tourismBookings.id, payments.tourismBookingId))
      .innerJoin(users, eq(users.id, payments.userId))
      .where(
        and(
          eq(payments.status, 'reported'),
          eq(payments.provider, 'manual'),
          collectedBy(collector),
        ),
      )
      .orderBy(asc(payments.reportedAt));
    const stretches = new Map(
      await Promise.all(
        rows
          .filter((r) => r.pack)
          .map(async (r) => [r.pack!.id, await this.packs.stretch(r.pack!)] as const),
      ),
    );
    const tourismDescriptions = new Map(
      await Promise.all(
        rows
          .filter((r) => r.tourism)
          .map(async (r) => [r.tourism!.id, await this.tourism.describe(r.tourism!)] as const),
      ),
    );
    return rows.map((r) => ({
      payment: toPayment(r.payment),
      tourismBooking: r.tourism
        ? {
            id: r.tourism.id,
            code: r.tourism.code,
            description: tourismDescriptions.get(r.tourism.id) ?? '',
            status: r.tourism.status,
          }
        : null,
      booking: r.booking
        ? {
            id: r.booking.id,
            code: r.booking.code,
            status: r.booking.status,
            route: r.route ?? '',
            departsAt: toNetworkIso(r.booking.departsAt),
            expiresAt:
              r.booking.status === 'held' && r.booking.expiresAt
                ? r.booking.expiresAt.toISOString()
                : null,
          }
        : null,
      tripPack: r.pack
        ? {
            id: r.pack.id,
            code: r.pack.code,
            description: `${r.pack.trips} viajes · ${stretches.get(r.pack.id) ?? ''}`,
            status: r.pack.status,
          }
        : null,
      operator: r.operator
        ? { id: r.operator.id, name: r.operator.trade ?? r.operator.legal }
        : null,
      payer: {
        name: [r.payer.firstName, r.payer.lastName].filter(Boolean).join(' ') || '—',
        email: r.payer.email,
        phone: r.payer.phone,
      },
    }));
  }

  /**
   * Staff found the money: confirms the booking like an automatic adapter would (or marks the
   * payment for refund when the booking can no longer be confirmed or the amount falls short).
   */
  async confirmReported(
    paymentId: string,
    collector: string | null,
    receivedAmount: string | undefined,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Payment> {
    const payment = await this.requireReported(paymentId, collector);
    if (payment.userId === auth.user.id)
      throw conflict('Staff cannot verify their own payment', 'CANNOT_VERIFY_OWN_PAYMENT');
    await this.database.db
      .update(payments)
      .set({ reviewedByUserId: auth.user.id })
      .where(eq(payments.id, paymentId));
    const result = await this.receive({
      provider: 'manual',
      reference: payment.reference,
      amount: receivedAmount ?? payment.amount,
      currency: payment.currency,
      providerReference: payment.payerReference ?? payment.reference,
    });
    await this.audit.record({
      action: 'payment.verified',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: paymentId,
      ip: meta.ip,
      metadata: { receivedAmount: receivedAmount ?? payment.amount, outcome: result.status },
    });
    return toPayment(result);
  }

  /** Staff did not find the money: the payer is told why and gets a fresh hold to try again. */
  async rejectReported(
    paymentId: string,
    collector: string | null,
    reason: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Payment> {
    const rejectionReason = reason.trim();
    const row = await this.database.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for('update');
      if (!locked || locked.provider !== 'manual' || locked.collectorOrganizationId !== collector)
        throw notFound('Payment not found');
      if (locked.status !== 'reported') {
        throw conflict('This payment is not waiting for verification', 'PAYMENT_NOT_REPORTED');
      }
      if (locked.tourismBookingId) {
        await this.tourism.extendPayment(tx, locked.tourismBookingId);
      } else if (locked.tripPackId) {
        await this.packs.extendPayment(tx, locked.tripPackId);
      } else {
        const [held] = await tx
          .select({ fromStopId: bookings.fromStopId })
          .from(bookings)
          .where(eq(bookings.id, locked.bookingId!));
        const minutes = held
          ? await holdMinutesFor(tx, held.fromStopId, this.config.get('BOOKING_HOLD_MINUTES'))
          : this.config.get('BOOKING_HOLD_MINUTES');
        await tx
          .update(bookings)
          .set({ expiresAt: new Date(Date.now() + minutes * 60_000) })
          .where(and(eq(bookings.id, locked.bookingId!), eq(bookings.status, 'held')));
      }
      const [updated] = await tx
        .update(payments)
        .set({ status: 'rejected', rejectionReason, reviewedByUserId: auth.user.id })
        .where(eq(payments.id, paymentId))
        .returning();
      return updated!;
    });
    await this.audit.record({
      action: 'payment.rejected',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: paymentId,
      ip: meta.ip,
      metadata: {
        bookingId: row.bookingId,
        tripPackId: row.tripPackId,
        tourismBookingId: row.tourismBookingId,
        reason: rejectionReason,
      },
    });
    if (row.tourismBookingId) {
      const tourismId = row.tourismBookingId;
      this.notifications.later(async () => {
        const booking = await this.tourism.row(this.database.db, tourismId);
        if (!booking) return null;
        return {
          kind: 'payment_rejected',
          userIds: [booking.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'tourismBookingId', id: tourismId },
          text: (m) => m.tourismPaymentRejected(booking.code, rejectionReason),
        };
      });
      return toPayment(row);
    }
    if (row.tripPackId) {
      const packId = row.tripPackId;
      this.notifications.later(async () => {
        const pack = await this.packs.row(this.database.db, packId);
        if (!pack) return null;
        return {
          kind: 'payment_rejected',
          userIds: [pack.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'tripPackId', id: packId },
          text: (m) => m.tripPackPaymentRejected(pack.code, rejectionReason),
        };
      });
      return toPayment(row);
    }
    const bookingId = row.bookingId!;
    this.notifications.later(async () => {
      const booking = await this.notifications.booking(bookingId);
      return {
        kind: 'payment_rejected',
        userIds: [booking.userId],
        app: 'passenger',
        email: true,
        reference: { key: 'bookingId', id: bookingId },
        text: (m) => m.paymentRejected(booking.code, rejectionReason),
      };
    });
    return toPayment(row);
  }

  // --- Receiving accounts (the platform's, or an operator's that collects itself) --------------

  async accounts(owner: string | null): Promise<PaymentAccount[]> {
    const rows = await this.database.db.select().from(paymentAccounts).where(accountOwner(owner));
    return rows
      .map(toAccount)
      .sort((a, b) => PAYMENT_METHODS.indexOf(a.method) - PAYMENT_METHODS.indexOf(b.method));
  }

  async setAccount(
    owner: string | null,
    method: PaymentMethod,
    input: PaymentAccountInput,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<PaymentAccount> {
    const fields = Object.fromEntries(
      Object.entries(input.fields).map(([k, v]) => [k, String(v).trim()]),
    );
    const problem = paymentAccountProblem(method, fields);
    if (problem) throw new ApiException('VALIDATION_FAILED', problem, HttpStatus.BAD_REQUEST);
    if (!input.active) await this.assertKeepsAnActiveAccount(owner, method);
    const values = { fields, active: input.active, updatedByUserId: auth.user.id };
    const { row } = await this.database.db.transaction(async (tx) => {
      // Serialize writes for this owner/method so concurrent first-time saves have one
      // consistent before/after audit record instead of racing into a unique-key 500.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`${owner ?? 'platform'}:${method}`}))`,
      );
      const [before] = await tx
        .select()
        .from(paymentAccounts)
        .where(and(accountOwner(owner), eq(paymentAccounts.method, method)));
      const [saved] = await tx
        .insert(paymentAccounts)
        .values({ organizationId: owner, method, ...values })
        .onConflictDoUpdate({
          target: [paymentAccounts.organizationId, paymentAccounts.method],
          set: { ...values, updatedAt: new Date() },
        })
        .returning();
      await recordChanges(tx, {
        entity: 'payment_account',
        organizationId: owner,
        userId: auth.user.id,
        changes: [
          {
            key: method,
            from: before ? { fields: before.fields, active: before.active } : null,
            to: { fields, active: input.active },
          },
        ],
      });
      return { row: saved! };
    });
    await this.audit.record({
      action: 'payment_account.saved',
      actorUserId: auth.user.id,
      targetType: 'payment_account',
      targetId: row!.id,
      ip: meta.ip,
      metadata: { organizationId: owner, method, active: input.active },
    });
    this.tellMoneySetting(owner, `la cuenta donde se cobra (${method})`, auth);
    return toAccount(row!);
  }

  async removeAccount(
    owner: string | null,
    method: PaymentMethod,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const [current] = await this.database.db
      .select({ active: paymentAccounts.active })
      .from(paymentAccounts)
      .where(and(accountOwner(owner), eq(paymentAccounts.method, method)));
    if (current?.active) await this.assertKeepsAnActiveAccount(owner, method);
    const [row] = await this.database.db
      .delete(paymentAccounts)
      .where(and(accountOwner(owner), eq(paymentAccounts.method, method)))
      .returning();
    if (!row) throw notFound('No account for this method');
    await recordChanges(this.database.db, {
      entity: 'payment_account',
      organizationId: owner,
      userId: auth.user.id,
      changes: [{ key: method, from: { fields: row.fields, active: row.active }, to: null }],
    });
    await this.audit.record({
      action: 'payment_account.removed',
      actorUserId: auth.user.id,
      targetType: 'payment_account',
      targetId: row.id,
      ip: meta.ip,
      metadata: { organizationId: owner, method },
    });
    this.tellMoneySetting(owner, `se quitó la cuenta donde se cobra (${method})`, auth);
  }

  /**
   * An operator that collects with its own accounts cannot end up with none active: its
   * passengers would have nowhere to pay online. It must first go back to the platform's
   * collection (the platform's own accounts are the admin's business).
   */
  private async assertKeepsAnActiveAccount(owner: string | null, method: PaymentMethod) {
    if (!owner || (await this.collectorFor(owner)) !== owner) return;
    const others = await this.database.db
      .select({ method: paymentAccounts.method })
      .from(paymentAccounts)
      .where(and(accountOwner(owner), eq(paymentAccounts.active, true)));
    if (others.every((a) => a.method === method)) {
      throw conflict(
        'Tu empresa cobra con sus cuentas: deja al menos una cuenta activa o pídele a VTP volver a cobrar por la plataforma.',
      );
    }
  }

  /**
   * Whoever holds the session is not always the owner: the other people who handle the money
   * hear about a change to where passengers pay or to a hand-set rate (ADR-215). Never the
   * person who made it. `owner` null is the platform's own setting.
   */
  private tellMoneySetting(owner: string | null, what: string, actor: Authenticated): void {
    const by = [actor.user.firstName, actor.user.lastName].filter(Boolean).join(' ') || 'Alguien';
    this.notifications.later(async () => {
      const staff = await this.database.db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.platformRole, financeRoles()));
      const members = owner
        ? await this.database.db
            .select({ id: memberships.userId })
            .from(memberships)
            .where(
              and(
                eq(memberships.organizationId, owner),
                inArray(memberships.role, [
                  ...new Set(['owner' as const, ...rolesWith('finance.manage')]),
                ]),
              ),
            )
        : [];
      const userIds = [...new Set([...staff, ...members].map((u) => u.id))].filter(
        (id) => id !== actor.user.id,
      );
      return {
        kind: 'safety_alert',
        userIds,
        app: 'transport',
        email: true,
        text: (m) => m.moneySettingChanged(what, by),
      };
    });
  }

  private async requireReported(paymentId: string, collector: string | null): Promise<PaymentRow> {
    const [payment] = await this.database.db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId));
    if (!payment || payment.provider !== 'manual' || payment.collectorOrganizationId !== collector)
      throw notFound('Payment not found');
    if (payment.status !== 'reported') {
      throw conflict('This payment is not waiting for verification', 'PAYMENT_NOT_REPORTED');
    }
    return payment;
  }

  /**
   * Voids pending payments whose booking was cancelled or expired; money that still arrives for
   * them is refunded by `receive` either way. Lazy, like the release of expired holds.
   */
  /**
   * Releases every hold that ran out, cancels the unpaid payments of what is no longer waiting,
   * and expires unpaid trip packs, for everyone at once (ADR-159). The same cleanup already runs
   * for one person when they look at or pay something; this one does not wait for anybody.
   */
  async sweepExpired(): Promise<{ holds: number }> {
    const holds = await expireHolds(this.database.db);
    await this.packs.sweep();
    await this.tourism.sweep();
    await this.voidStale();
    return { holds };
  }

  /**
   * Cancels the unpaid payments of what is no longer waiting. A request passes `userId` and only
   * touches that person's payments (ADR-167); the periodic sweep passes none and cleans for all.
   */
  private async voidStale(userId?: string): Promise<void> {
    const ofUser = userId ? eq(payments.userId, userId) : undefined;
    await this.database.db
      .update(payments)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(payments.status, 'pending'),
          ofUser,
          inArray(
            payments.tripPackId,
            this.database.db
              .select({ id: tripPacks.id })
              .from(tripPacks)
              .where(ne(tripPacks.status, 'pending_payment')),
          ),
        ),
      );
    await this.database.db
      .update(payments)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(payments.status, 'pending'),
          ofUser,
          inArray(
            payments.tourismBookingId,
            this.database.db
              .select({ id: tourismBookings.id })
              .from(tourismBookings)
              .where(ne(tourismBookings.status, 'pending_payment')),
          ),
        ),
      );
    await this.database.db
      .update(payments)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(payments.status, 'pending'),
          ofUser,
          inArray(
            payments.bookingId,
            this.database.db
              .select({ id: bookings.id })
              .from(bookings)
              .where(ne(bookings.status, 'held')),
          ),
        ),
      );
  }

  private async requireHeld(
    userId: string,
    bookingId: string,
  ): Promise<{ booking: BookingRow; organizationId: string }> {
    await expireHolds(this.database.db, { userId });
    await this.voidStale(userId);
    const [row] = await this.database.db
      .select({ booking: bookings, organizationId: trips.organizationId })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
    if (!row) throw notFound('Booking not found');
    if (row.booking.status !== 'held' || !row.booking.expiresAt) {
      throw conflict(
        'This booking is no longer waiting for payment',
        'BOOKING_NOT_AWAITING_PAYMENT',
      );
    }
    return row;
  }

  /** The operator's id when it collects its own payments (ADR-027), else null (the platform). */
  private async collectorFor(organizationId: string): Promise<string | null> {
    const { paymentCollection } = await policyFor(this.database.db, organizationId);
    return paymentCollection === 'operator' ? organizationId : null;
  }

  private async optionsFor(
    booking: BookingRow,
    organizationId: string,
    collector: string | null,
  ): Promise<PaymentOption[]> {
    const rows = await this.database.db
      .select({ currency: exchangeRates.currency, unitsPerUsd: exchangeRates.unitsPerUsd })
      .from(exchangeRates)
      .where(eq(exchangeRates.organizationId, organizationId));
    return this.convertedOptions(
      booking.totalAmount,
      booking.currency,
      await this.withOfficialRates(rows),
      collector,
      await this.methodRules.blocked(organizationId),
    );
  }

  /** Trip packs: the platform sells them, at its own rates, into its own accounts. */
  private async packOptionsFor(pack: {
    price: string;
    currency: Currency;
  }): Promise<PaymentOption[]> {
    // Only fresh rates: the bolívar moves fast, and the platform bears the loss of a stale one.
    const rows = await this.database.db
      .select()
      .from(platformExchangeRates)
      .where(
        gt(
          platformExchangeRates.updatedAt,
          new Date(Date.now() - PLATFORM_RATE_MAX_HOURS * 3600_000),
        ),
      );
    return this.convertedOptions(
      pack.price,
      pack.currency,
      await this.withOfficialRates(rows),
      null,
      await this.methodRules.blocked(null),
    );
  }

  /**
   * Bolívars always at the BCV's official rate in force (ADR-048); reais (PIX) at the official
   * PTAX rate when it is recent (ADR-227), else at the rate set by hand, if any. Without a recent
   * BCV rate nothing is offered in bolívares.
   */
  private async withOfficialRates(
    rows: { currency: RateCurrency; unitsPerUsd: string }[],
  ): Promise<{ currency: RateCurrency; unitsPerUsd: string }[]> {
    const [bcv, brl] = await Promise.all([this.bcv.current(), this.brl.current()]);
    return withOfficialRates(rows, {
      bcv: bcv?.unitsPerUsd ?? null,
      brl: brl?.unitsPerUsd ?? null,
    });
  }

  /**
   * The online methods a buyer of `organizationId`'s fares in `currency` can use now: the same
   * filters as paying (collector, active account, blocked by the platform or the organization, a
   * rate to convert), asked for a dummy amount (ADR-229).
   */
  async availableMethods(organizationId: string, currency: Currency): Promise<PaymentMethod[]> {
    const rows = await this.database.db
      .select({ currency: exchangeRates.currency, unitsPerUsd: exchangeRates.unitsPerUsd })
      .from(exchangeRates)
      .where(eq(exchangeRates.organizationId, organizationId));
    const options = await this.convertedOptions(
      '1.00',
      currency,
      await this.withOfficialRates(rows),
      await this.collectorFor(organizationId),
      await this.methodRules.blocked(organizationId),
    );
    return options.map((o) => o.method);
  }

  /**
   * Who cannot take online payments for lack of an active account: the platform itself, and the
   * active operators that collect with their own accounts (ADR-229). Empty with a provider that
   * needs no accounts (the simulated one).
   */
  async collectionGaps(): Promise<PaymentCollectionGaps> {
    if (!this.provider?.manual) return { platformHasNoAccounts: false, operators: [] };
    const { db } = this.database;
    const active = await db
      .select({ organizationId: paymentAccounts.organizationId })
      .from(paymentAccounts)
      .where(eq(paymentAccounts.active, true));
    const withAccount = new Set(active.map((a) => a.organizationId));
    const own = await db
      .select({
        id: organizations.id,
        tradeName: organizations.tradeName,
        legalName: organizations.legalName,
      })
      .from(organizationPolicies)
      .innerJoin(organizations, eq(organizations.id, organizationPolicies.organizationId))
      .where(
        and(
          eq(organizationPolicies.paymentCollection, 'operator'),
          eq(organizations.status, 'active'),
        ),
      );
    return {
      platformHasNoAccounts: !withAccount.has(null),
      operators: own
        .filter((o) => !withAccount.has(o.id))
        .map((o) => ({ id: o.id, name: o.tradeName ?? o.legalName })),
    };
  }

  private async convertedOptions(
    amount: string,
    from: Currency,
    rateRows: { currency: RateCurrency; unitsPerUsd: string }[],
    collector: string | null,
    blocked: Set<PaymentMethod>,
  ): Promise<PaymentOption[]> {
    const rates = new Map<RateCurrency, string>(rateRows.map((r) => [r.currency, r.unitsPerUsd]));
    const available = this.provider ? await this.provider.methods(collector) : [];
    return PAYMENT_METHODS.flatMap((method) => {
      if (!available.includes(method) || blocked.has(method)) return [];
      const currency = PAYMENT_METHOD_CURRENCY[method];
      const converted = convert(amount, from, currency, rates);
      return converted ? [{ method, currency, ...converted }] : [];
    });
  }
}

/** Other payments of the same booking or trip pack. */
const sameSubject = (payment: Pick<PaymentRow, 'bookingId' | 'tripPackId' | 'tourismBookingId'>) =>
  payment.tourismBookingId
    ? eq(payments.tourismBookingId, payment.tourismBookingId)
    : payment.tripPackId
      ? eq(payments.tripPackId, payment.tripPackId)
      : eq(payments.bookingId, payment.bookingId!);

/** Payments received by an operator, or (null) by the platform. */
export const collectedBy = (collector: string | null) =>
  collector
    ? eq(payments.collectorOrganizationId, collector)
    : isNull(payments.collectorOrganizationId);

/** Rejects a rate more than `RATE_MAX_CHANGE_PERCENT` away from the one saved (ADR-215). */
export function assertRateJump(
  before: { currency: string; unitsPerUsd: string }[],
  sent: { currency: string; unitsPerUsd: string }[],
) {
  const was = new Map(before.map((r) => [r.currency, toScaled(r.unitsPerUsd, 4)]));
  for (const rate of sent) {
    const old = was.get(rate.currency);
    if (!old || old <= 0n) continue;
    const next = toScaled(rate.unitsPerUsd, 4);
    const diff = next > old ? next - old : old - next;
    if (diff * 100n > old * BigInt(RATE_MAX_CHANGE_PERCENT)) {
      throw ApiException.conflict('That rate changes too much at once', 'RATE_CHANGE_TOO_BIG');
    }
  }
}

function assertRates(input: ReplaceExchangeRatesRequest) {
  const currencies = input.rates.map((r) => r.currency);
  if (new Set(currencies).size !== currencies.length) {
    throw new ApiException(
      'VALIDATION_FAILED',
      'Each currency can appear only once',
      HttpStatus.BAD_REQUEST,
    );
  }
  for (const rate of input.rates) {
    if (toScaled(rate.unitsPerUsd, 4) <= 0n) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Rates must be greater than zero',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}

function toAccount(row: PaymentAccountRow): PaymentAccount {
  return {
    method: row.method,
    fields: row.fields,
    active: row.active,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function randomCode(length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}
