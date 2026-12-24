import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  TOURISM_BOOKING_MAX_SEATS,
  TOURISM_PAYMENT_MINUTES,
  formatPaymentAmount,
  refundPercentFor,
  TOURISM_REFUND_TIERS,
  type TourismCancellationQuote,
  type Locale,
  tourismCode,
  type AdminTourismBooking,
  type CreateTourismBookingRequest,
  type TourismBooking,
} from '@vtp/shared-types';
import { and, asc, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import {
  DatabaseService,
  type Database,
  type Transaction,
} from '../../database/database.service.js';
import {
  percentOf,
  recordTourismEarning,
  recordTourismRefund,
  shareOf,
} from '../settlements/ledger.js';
import { settlementEntries } from '../settlements/settlements.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { currentPayment, toPayment } from '../payments/payment-view.js';
import { payments } from '../payments/payments.schema.js';
import {
  tourismBookings,
  tourismDepartures,
  tourismItems,
  tourismReviews,
} from './tourism.schema.js';

type BookingRow = typeof tourismBookings.$inferSelect;
export type TourismBookingRow = BookingRow;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomCode = (length: number) =>
  Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

const MINUTE_MS = 60_000;

/** Bookings that keep seats off sale: paid, or waiting for the payment inside its time. */
export const holdingSeats = () =>
  or(
    eq(tourismBookings.status, 'confirmed'),
    and(
      eq(tourismBookings.status, 'pending_payment'),
      gt(tourismBookings.paymentDueAt, sql`now()`),
    ),
  );

/** Seats reserving a departure, by departure id. */
export async function seatsHeld(
  db: Database | Transaction,
  departureIds: string[],
): Promise<Map<string, number>> {
  if (departureIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: tourismBookings.departureId,
      seats: sql<number>`coalesce(sum(${tourismBookings.seats}), 0)::int`,
    })
    .from(tourismBookings)
    .where(and(inArray(tourismBookings.departureId, departureIds), holdingSeats()))
    .groupBy(tourismBookings.departureId);
  return new Map(rows.map((r) => [r.id, r.seats]));
}

/** What the cancellation notice says, in the traveler's language. */
function cancelDetail(
  locale: Locale,
  o: { cancelling: number; whole: boolean },
  money: string | null,
): string {
  const seatsText =
    locale === 'en'
      ? `${o.cancelling} ${o.cancelling === 1 ? 'seat' : 'seats'}`
      : `${o.cancelling} ${o.cancelling === 1 ? 'cupo' : 'cupos'}`;
  if (locale === 'en') {
    const what = o.whole
      ? 'we cancelled it'
      : `we cancelled ${seatsText}; the rest stays confirmed`;
    return money ? `${what}. We will send back ${money}.` : `${what}.`;
  }
  if (locale === 'pt-BR') {
    const what = o.whole
      ? 'cancelamos a reserva'
      : `cancelamos ${seatsText}; o restante segue confirmado`;
    return money ? `${what}. Vamos devolver ${money}.` : `${what}.`;
  }
  const what = o.whole ? 'la cancelamos' : `cancelamos ${seatsText}; el resto sigue confirmado`;
  return money ? `${what}. Te devolveremos ${money}.` : `${what}.`;
}

/**
 * Tourism bookings: the traveler holds seats on a departure, pays the platform, and the booking
 * is confirmed (ADR-262). Payment itself lives in `PaymentsService`, like trip packs.
 */
@Injectable()
export class TourismBookingsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(
    auth: Authenticated,
    input: CreateTourismBookingRequest,
    meta: RequestMeta,
  ): Promise<TourismBooking> {
    if (input.seats < 1 || input.seats > TOURISM_BOOKING_MAX_SEATS) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Cantidad de cupos no válida.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const id = await this.database.db.transaction(async (tx) => {
      // The departure row is the lock: two travelers never take the last seats together.
      const [departure] = await tx
        .select()
        .from(tourismDepartures)
        .where(eq(tourismDepartures.id, input.departureId))
        .for('update');
      const [item] = departure
        ? await tx.select().from(tourismItems).where(eq(tourismItems.id, departure.itemId))
        : [];
      if (!departure || !item?.published) {
        throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
      }
      if (departure.status !== 'open' || departure.startsAt.getTime() <= Date.now()) {
        throw ApiException.conflict(
          'Esta salida ya no está disponible.',
          'TOURISM_DEPARTURE_CLOSED',
        );
      }
      const unit = departure.price ?? item.priceFrom;
      if (!unit) {
        throw ApiException.conflict(
          'Esta oferta se consulta por WhatsApp.',
          'TOURISM_PRICE_ON_REQUEST',
        );
      }
      const held = (await seatsHeld(tx, [departure.id])).get(departure.id) ?? 0;
      if (departure.capacity - held < input.seats) {
        throw ApiException.conflict(
          'No quedan tantos cupos en esta salida.',
          'TOURISM_NOT_ENOUGH_SEATS',
        );
      }
      for (let attempt = 0; attempt < 5; attempt++) {
        const [row] = await tx
          .insert(tourismBookings)
          .values({
            code: `TB-${randomCode(6)}`,
            userId: auth.user.id,
            departureId: departure.id,
            seats: input.seats,
            unitPrice: unit,
            total: (Number(unit) * input.seats).toFixed(2),
            contactName: input.contactName.trim(),
            contactPhone: input.contactPhone.trim(),
            paymentDueAt: new Date(Date.now() + TOURISM_PAYMENT_MINUTES * MINUTE_MS),
          })
          .onConflictDoNothing({ target: tourismBookings.code })
          .returning({ id: tourismBookings.id });
        if (row) return row.id;
      }
      throw new Error('Could not generate a unique tourism booking code');
    });
    await this.audit.record({
      action: 'tourism_booking.created',
      actorUserId: auth.user.id,
      targetType: 'tourism_booking',
      targetId: id,
      ip: meta.ip,
    });
    return this.getMine(auth.user.id, id);
  }

  async getMine(userId: string, id: string): Promise<TourismBooking> {
    await this.sweep();
    const [row] = await this.database.db
      .select()
      .from(tourismBookings)
      .where(and(eq(tourismBookings.id, id), eq(tourismBookings.userId, userId)));
    if (!row) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
    return (await this.views([row]))[0]!;
  }

  async listMine(userId: string): Promise<TourismBooking[]> {
    await this.sweep();
    const rows = await this.database.db
      .select()
      .from(tourismBookings)
      .where(eq(tourismBookings.userId, userId))
      .orderBy(desc(tourismBookings.createdAt))
      .limit(50);
    return this.views(rows);
  }

  /** The traveler gives up a booking that is not paid yet; the seats go back on sale. */
  async cancelMine(auth: Authenticated, id: string, meta: RequestMeta): Promise<TourismBooking> {
    const [current] = await this.database.db
      .select({ status: tourismBookings.status })
      .from(tourismBookings)
      .where(and(eq(tourismBookings.id, id), eq(tourismBookings.userId, auth.user.id)));
    if (current?.status === 'confirmed') {
      // A paid booking: the whole of it, refunded by the hours left (ADR-267).
      const quote = await this.quoteCancellation(auth, id);
      if (!quote.cancellable) {
        throw ApiException.conflict(
          quote.reason ?? 'Esta reserva ya no se puede cancelar.',
          'TOURISM_BOOKING_NOT_CANCELLABLE',
        );
      }
      await this.refundPaid(id, quote.refundPercent, undefined, auth, meta, auth.user.id);
      return this.getMine(auth.user.id, id);
    }
    const cancelled = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(tourismBookings)
        .where(and(eq(tourismBookings.id, id), eq(tourismBookings.userId, auth.user.id)))
        .for('update');
      if (!row) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
      if (row.status !== 'pending_payment') {
        throw ApiException.conflict(
          row.status === 'confirmed'
            ? 'Esta reserva ya no se puede cancelar.'
            : 'Esta reserva ya no está esperando el pago.',
          'TOURISM_BOOKING_NOT_CANCELLABLE',
        );
      }
      const [reported] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.tourismBookingId, id), eq(payments.status, 'reported')));
      if (reported) {
        throw ApiException.conflict(
          'Hay un pago en verificación: espera su resultado.',
          'PAYMENT_UNDER_REVIEW',
        );
      }
      await tx
        .update(payments)
        .set({ status: 'cancelled' })
        .where(and(eq(payments.tourismBookingId, id), eq(payments.status, 'pending')));
      await tx
        .update(tourismBookings)
        .set({ status: 'cancelled' })
        .where(eq(tourismBookings.id, id));
      return true;
    });
    if (cancelled) {
      await this.audit.record({
        action: 'tourism_booking.cancelled',
        actorUserId: auth.user.id,
        targetType: 'tourism_booking',
        targetId: id,
        ip: meta.ip,
      });
    }
    return this.getMine(auth.user.id, id);
  }

  /** What the traveler would get back if they cancelled a paid booking now (ADR-267). */
  async quoteCancellation(auth: Authenticated, id: string): Promise<TourismCancellationQuote> {
    const [row] = await this.database.db
      .select({ booking: tourismBookings, startsAt: tourismDepartures.startsAt })
      .from(tourismBookings)
      .innerJoin(tourismDepartures, eq(tourismDepartures.id, tourismBookings.departureId))
      .where(and(eq(tourismBookings.id, id), eq(tourismBookings.userId, auth.user.id)));
    if (!row) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
    const tiers = [...TOURISM_REFUND_TIERS];
    const no = (reason: string): TourismCancellationQuote => ({
      cancellable: false,
      reason,
      refundPercent: 0,
      refund: null,
      tiers,
    });
    if (row.booking.status !== 'confirmed') return no('Solo se reembolsa una reserva pagada.');
    const hoursLeft = (row.startsAt.getTime() - Date.now()) / 3_600_000;
    if (hoursLeft <= 0) return no('La salida ya ocurrió.');
    const [payment] = await this.database.db
      .select()
      .from(payments)
      .where(and(eq(payments.tourismBookingId, id), eq(payments.status, 'confirmed')));
    const [earlier] = await this.database.db
      .select({ id: settlementEntries.id })
      .from(settlementEntries)
      .where(
        and(eq(settlementEntries.tourismBookingId, id), eq(settlementEntries.kind, 'cancellation')),
      );
    if (earlier || payment?.excessAmount) return no('Esta reserva ya tuvo un reembolso.');
    const refundPercent = refundPercentFor(tiers, hoursLeft);
    const paid = payment ? (payment.receivedAmount ?? payment.amount) : null;
    return {
      cancellable: true,
      reason: null,
      refundPercent,
      refund:
        payment && paid && refundPercent > 0
          ? { amount: percentOf(paid, refundPercent), currency: payment.currency }
          : null,
      tiers,
    };
  }

  /** Staff: the bookings of a departure (the traveler list). */
  async ofDeparture(departureId: string, scope?: string): Promise<AdminTourismBooking[]> {
    if (scope) {
      const [owned] = await this.database.db
        .select({ id: tourismDepartures.id })
        .from(tourismDepartures)
        .innerJoin(tourismItems, eq(tourismItems.id, tourismDepartures.itemId))
        .where(and(eq(tourismDepartures.id, departureId), eq(tourismItems.organizationId, scope)));
      if (!owned) throw new ApiException('NOT_FOUND', 'Departure not found', HttpStatus.NOT_FOUND);
    }
    await this.sweep();
    const rows = await this.database.db
      .select({
        booking: tourismBookings,
        first: users.firstName,
        last: users.lastName,
        email: users.email,
        phone: users.phone,
      })
      .from(tourismBookings)
      .innerJoin(users, eq(users.id, tourismBookings.userId))
      .where(eq(tourismBookings.departureId, departureId))
      .orderBy(asc(tourismBookings.createdAt));
    const views = await this.views(rows.map((r) => r.booking));
    return rows.map((r, i) => {
      const { payment: _payment, review: _review, canReview: _canReview, ...view } = views[i]!;
      return {
        ...view,
        paid: r.booking.status === 'confirmed',
        traveler: {
          name: [r.first, r.last].filter(Boolean).join(' ') || r.booking.contactName,
          email: r.email,
          phone: r.phone,
        },
      };
    });
  }

  // --- What `PaymentsService` needs (same shape as trip packs) -------------------------------

  async row(db: Database | Transaction, id: string): Promise<BookingRow | undefined> {
    const [row] = await db.select().from(tourismBookings).where(eq(tourismBookings.id, id));
    return row;
  }

  /** Locks a booking that still waits for the money (a reported payment keeps it waiting). */
  async lockPending(tx: Transaction, id: string): Promise<BookingRow | null> {
    const [row] = await tx
      .select()
      .from(tourismBookings)
      .where(eq(tourismBookings.id, id))
      .for('update');
    if (!row || row.status !== 'pending_payment') return null;
    if (row.paymentDueAt && row.paymentDueAt.getTime() < Date.now()) {
      const [reported] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.tourismBookingId, id), eq(payments.status, 'reported')));
      if (!reported) return null;
    }
    return row;
  }

  /**
   * The money arrived: confirms the booking. A booking whose time ran out is still confirmed when
   * nobody took its seats meanwhile; otherwise null (the payment is refunded). Runs in the
   * payment's transaction.
   */
  async confirm(tx: Transaction, id: string): Promise<BookingRow | null> {
    const [row] = await tx
      .select()
      .from(tourismBookings)
      .where(eq(tourismBookings.id, id))
      .for('update');
    if (!row || (row.status !== 'pending_payment' && row.status !== 'expired')) return null;
    const [departure] = await tx
      .select()
      .from(tourismDepartures)
      .where(eq(tourismDepartures.id, row.departureId))
      .for('update');
    if (!departure || departure.status !== 'open') return null;
    if (row.status === 'expired') {
      const held = (await seatsHeld(tx, [departure.id])).get(departure.id) ?? 0;
      if (departure.capacity - held < row.seats) return null;
    }
    const [done] = await tx
      .update(tourismBookings)
      .set({ status: 'confirmed', confirmedAt: new Date(), paymentDueAt: null })
      .where(eq(tourismBookings.id, id))
      .returning();
    if (done) await recordTourismEarning(tx, id);
    return done ?? null;
  }

  /**
   * Staff cancel seats of a paid booking and send `refundPercent` % of their price back
   * (ADR-264, ADR-265). All the seats: the booking is cancelled and the payment joins the refund
   * queue. Some of them (`seats`): the booking keeps the rest and the refund goes out as the
   * payment's «excess», which can happen once. Either way the operator's earning is reversed by
   * the same share and the traveler is told. 0 % cancels without refunding.
   */
  async refundPaid(
    id: string,
    refundPercent: number,
    seats: number | undefined,
    auth: Authenticated,
    meta: RequestMeta,
    /** The traveler cancelling their own booking: only theirs. */
    ownerId?: string,
  ): Promise<void> {
    const outcome = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(tourismBookings)
        .where(
          ownerId
            ? and(eq(tourismBookings.id, id), eq(tourismBookings.userId, ownerId))
            : eq(tourismBookings.id, id),
        )
        .for('update');
      if (!row) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
      const notRefundable = () =>
        ApiException.conflict(
          'Solo se reembolsa una reserva pagada y que no tenga ya un reembolso.',
          'TOURISM_BOOKING_NOT_REFUNDABLE',
        );
      if (row.status !== 'confirmed') throw notRefundable();
      const cancelling = seats ?? row.seats;
      if (!Number.isInteger(cancelling) || cancelling < 1 || cancelling > row.seats) {
        throw new ApiException(
          'VALIDATION_FAILED',
          'Cantidad de cupos no válida.',
          HttpStatus.BAD_REQUEST,
        );
      }
      const whole = cancelling === row.seats;
      const [payment] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.tourismBookingId, id), eq(payments.status, 'confirmed')));
      const [earlier] = await tx
        .select({ id: settlementEntries.id })
        .from(settlementEntries)
        .where(
          and(
            eq(settlementEntries.tourismBookingId, id),
            eq(settlementEntries.kind, 'cancellation'),
          ),
        );
      if (earlier || payment?.excessAmount) throw notRefundable();

      const unit = row.unitPrice;
      const fareRefund = percentOf((Number(unit) * cancelling).toFixed(2), refundPercent);
      const paid = payment ? (payment.receivedAmount ?? payment.amount) : null;
      const moneyBack =
        paid && refundPercent > 0
          ? percentOf(shareOf(paid, String(cancelling), String(row.seats)), refundPercent)
          : null;
      await tx
        .update(tourismBookings)
        .set(
          whole
            ? { status: 'cancelled' }
            : {
                seats: row.seats - cancelling,
                total: (Number(unit) * (row.seats - cancelling)).toFixed(2),
              },
        )
        .where(eq(tourismBookings.id, id));
      if (payment && moneyBack) {
        await tx
          .update(payments)
          .set(
            whole ? { status: 'refund_due', refundAmount: moneyBack } : { excessAmount: moneyBack },
          )
          .where(eq(payments.id, payment.id));
      }
      if (refundPercent > 0) await recordTourismRefund(tx, id, fareRefund, cancelling);
      return {
        userId: row.userId,
        code: row.code,
        cancelling,
        whole,
        currency: payment?.currency ?? null,
        moneyBack,
      };
    });
    await this.audit.record({
      action: 'tourism_booking.refunded',
      actorUserId: auth.user.id,
      targetType: 'tourism_booking',
      targetId: id,
      ip: meta.ip,
      metadata: { refundPercent, seats: outcome.cancelling },
    });
    this.notifications.later(async () => ({
      kind: 'tourism_cancelled',
      userIds: [outcome.userId],
      app: 'passenger',
      email: true,
      reference: { key: 'tourismBookingId', id },
      text: (m, locale) => {
        const money =
          outcome.moneyBack && outcome.currency
            ? formatPaymentAmount(outcome.moneyBack, outcome.currency, locale)
            : null;
        return m.tourismCancelled(outcome.code, cancelDetail(locale, outcome, money));
      },
    }));
  }

  /** Staff rejected a reported payment: the traveler gets time to try again. */
  async extendPayment(tx: Transaction, id: string): Promise<void> {
    await tx
      .update(tourismBookings)
      .set({ paymentDueAt: new Date(Date.now() + TOURISM_PAYMENT_MINUTES * MINUTE_MS) })
      .where(and(eq(tourismBookings.id, id), eq(tourismBookings.status, 'pending_payment')));
  }

  /** Unpaid bookings past their time expire (unless a payment is being verified). */
  async sweep(): Promise<void> {
    const overdue = await this.database.db
      .select({ id: tourismBookings.id })
      .from(tourismBookings)
      .where(
        and(
          eq(tourismBookings.status, 'pending_payment'),
          lt(tourismBookings.paymentDueAt, new Date()),
        ),
      );
    if (overdue.length === 0) return;
    const reported = new Set(
      (
        await this.database.db
          .select({ id: payments.tourismBookingId })
          .from(payments)
          .where(
            and(
              inArray(
                payments.tourismBookingId,
                overdue.map((o) => o.id),
              ),
              eq(payments.status, 'reported'),
            ),
          )
      ).map((r) => r.id),
    );
    const ids = overdue.map((o) => o.id).filter((id) => !reported.has(id));
    if (ids.length === 0) return;
    await this.database.db
      .update(tourismBookings)
      .set({ status: 'expired' })
      .where(and(inArray(tourismBookings.id, ids), eq(tourismBookings.status, 'pending_payment')));
  }

  /** A short description for staff queues and notices. */
  async describe(row: Pick<BookingRow, 'departureId' | 'seats'>): Promise<string> {
    const [r] = await this.database.db
      .select({ item: tourismItems, startsAt: tourismDepartures.startsAt })
      .from(tourismDepartures)
      .innerJoin(tourismItems, eq(tourismItems.id, tourismDepartures.itemId))
      .where(eq(tourismDepartures.id, row.departureId));
    if (!r) return '';
    const title = r.item.content.es?.title ?? r.item.slug;
    return `${title} · ${row.seats} cupo${row.seats === 1 ? '' : 's'}`;
  }

  private async views(rows: BookingRow[]): Promise<TourismBooking[]> {
    if (rows.length === 0) return [];
    const departures = await this.database.db
      .select({ departure: tourismDepartures, item: tourismItems })
      .from(tourismDepartures)
      .innerJoin(tourismItems, eq(tourismItems.id, tourismDepartures.itemId))
      .where(
        inArray(
          tourismDepartures.id,
          rows.map((r) => r.departureId),
        ),
      );
    const byDeparture = new Map(departures.map((d) => [d.departure.id, d]));
    const paymentRows = await this.database.db
      .select()
      .from(payments)
      .where(
        inArray(
          payments.tourismBookingId,
          rows.map((r) => r.id),
        ),
      );
    const reviewRows = await this.database.db
      .select()
      .from(tourismReviews)
      .where(
        inArray(
          tourismReviews.bookingId,
          rows.map((r) => r.id),
        ),
      );
    return rows.map((row) => {
      const found = byDeparture.get(row.departureId)!;
      const review = reviewRows.find((r) => r.bookingId === row.id) ?? null;
      const mine = paymentRows.filter((p) => p.tourismBookingId === row.id);
      const payment = currentPayment(mine, row.status === 'pending_payment');
      return {
        id: row.id,
        code: row.code,
        status: row.status,
        seats: row.seats,
        unitPrice: row.unitPrice,
        total: row.total,
        currency: 'USD' as const,
        contactName: row.contactName,
        contactPhone: row.contactPhone,
        offer: {
          id: found.item.id,
          slug: found.item.slug,
          title: found.item.content.es?.title ?? found.item.slug,
          city: found.item.city,
          state: found.item.state,
          code: tourismCode(found.item.id),
        },
        departure: { id: found.departure.id, startsAt: found.departure.startsAt.toISOString() },
        paymentDueAt: row.paymentDueAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        payment: payment ? toPayment(payment) : null,
        review: review ? { rating: review.rating, comment: review.comment } : null,
        canReview:
          !review && row.status === 'confirmed' && found.departure.startsAt.getTime() <= Date.now(),
      };
    });
  }
}
