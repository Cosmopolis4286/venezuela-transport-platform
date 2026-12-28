import { driverRatings, inReviewWindow, lineReviewStatuses, noRating } from '../reviews/ratings.js';
import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BUYER_ID_TYPES,
  ABUSE_HOLD_WINDOW_HOURS,
  CASH_RESERVATION_CLOSES_HOURS,
  holdExpiryLimit,
  CASH_RESERVATION_NO_SHOW_LIMIT,
  cashRules,
  passengerTrustTier,
  type CashEligibility,
  formatPaymentAmount,
  EMPTY_SEATS_HOLD_MINUTES,
  MAX_SEATS_PER_BOOKING,
  TICKET_QR_PREFIX,
  toNetworkIso,
  refundPercentFor,
  type AdminBookingLookup,
  type Booking,
  type CancelDepartureResult,
  type CancellationQuote,
  type CreateBookingRequest,
  type InvoiceBuyer,
  refundTiersForScope,
  packCovers,
  TRIP_PACK_LIMITS,
  TRIP_PACK_RETURN_MINUTES,
  type TripManifest,
  type TripDelay,
  type TripSummary,
  type Pickup,
  type MovePassengersRequest,
  type MovePassengersResult,
  nextMonday,
  todayInVenezuela,
  type BookWeekRequest,
  type BookWeekResult,
  ageOn,
  isMinorAge,
  MINOR_AGE,
  minorsProblem,
  passengerAge,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, gt, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import type { HistoryPageQuery } from '../../common/pagination.dto.js';
import { alias } from 'drizzle-orm/pg-core';
import { ApiException } from '../../common/errors/api.exception.js';
import {
  DatabaseService,
  type Database,
  type Transaction,
} from '../../database/database.service.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { AuditService } from '../audit/audit.service.js';
import { applyBilling, correctFeeInvoice, refundFeeInvoice } from '../fiscal/fiscal-ledger.js';
import { invoices } from '../fiscal/fiscal.schema.js';
import { driverPhotos } from '../onboarding/onboarding.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';

/** Who acts: only the user matters here (the Telegram bot has no session). */
type Actor = Pick<Authenticated, 'user'>;
import { addDays } from '../network/departures.js';
import { holdMinutesFor } from '../network/hold-time.js';
import { routes, routeSchedules } from '../network/network.schema.js';
import { StopsService } from '../network/stops.service.js';
import { WalkInsService } from './walk-ins.service.js';
import { ConnectionsService } from './connections.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { parcels } from '../parcels/parcels.schema.js';
import {
  DISPATCH_ACTIONS_WINDOW_MS,
  DISPATCH_PACE_ACTIONS,
  isOverDispatchPace,
} from './dispatch-pace.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { addAmounts } from '../payments/money.js';
import { currentPayment, toPayment } from '../payments/payment-view.js';
import { departureText } from '../notifications/format.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { payments, type PaymentRow } from '../payments/payments.schema.js';
import {
  commissionFor,
  percentOf,
  policyFor,
  recordCancellation,
  recordEarning,
  reverseEarning,
  withServiceFee,
} from '../settlements/ledger.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import { ReferralsService } from '../referrals/referrals.service.js';
import { TripPacksService } from '../trip-packs/trip-packs.service.js';
import {
  bookingPassengers,
  bookings,
  seatPicks,
  trips,
  tripStopArrivals,
  type BookingPassengerRow,
  type BookingRow,
  type TripRow,
} from './bookings.schema.js';
import {
  defaultEmptySeatsPercent,
  emptySeatCents,
  emptySeatsOf,
  hasOpenEmptySeatsHold,
} from './empty-seats.js';
import {
  expireHolds,
  occupiesSeat,
  overlapsSegment,
  picksOfOthers,
  WHOLE_TRIP,
} from './occupancy.js';
import { compareSeats, isBookable, seatNumbersOf, TripsService } from './trips.service.js';

/** A person may keep a few unpaid holds at once, so seats cannot be hoarded. */
const MAX_ACTIVE_HOLDS_PER_USER = 3;

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const conflict = ApiException.conflict;

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (message = 'Booking not found') =>
  new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

const uniqueViolation = (error: unknown): string | undefined => {
  const cause = (error as { cause?: { code?: string; constraint?: string } }).cause ?? error;
  const pg = cause as { code?: string; constraint?: string };
  // 23P01: the exclusion constraint on overlapping stretches of one seat (ADR-163).
  if (pg.code === '23P01' && pg.constraint === 'booking_passengers_active_seat_excl') {
    return 'booking_passengers_active_seat_key';
  }
  // 40P01 deadlock detected / 40001 serialization failure: nothing was saved; try again.
  if (pg.code === '40P01' || pg.code === '40001') return 'retry';
  return pg.code === '23505' ? (pg.constraint ?? 'unique') : undefined;
};

export const drivers = alias(users, 'driver');

/** The trip's vehicle and driver; left-join `vehicles` and `drivers` on the trip. */
export const assignmentColumns = {
  vehicle: {
    id: vehicles.id,
    plate: vehicles.plate,
    label: vehicles.label,
    amenities: vehicles.amenities,
  },
  driver: { userId: drivers.id, firstName: drivers.firstName, lastName: drivers.lastName },
};

/** Where a booking is picked up at the door (ADR-054); null when at the stop. */
export const pickupOf = (booking: BookingRow): Pickup | null =>
  booking.pickupReference
    ? {
        reference: booking.pickupReference,
        latitude: booking.pickupLatitude,
        longitude: booking.pickupLongitude,
      }
    : null;

/** How many 4-digit PINs exist. */
const PIN_SPACE = 10_000;

function bookingCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `VTP-${code}`;
}

const cents = (amount: string) => Math.round(Number(amount) * 100);

/** What the passenger paid for the fares alone, without the service fee (ADR-029). */
const faresOf = (booking: Pick<BookingRow, 'totalAmount' | 'serviceFee'>) =>
  booking.serviceFee === null
    ? booking.totalAmount
    : fromCents(cents(booking.totalAmount) - cents(booking.serviceFee));
const fromCents = (value: number) => (value / 100).toFixed(2);

@Injectable()
export class BookingsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly trips: TripsService,
    private readonly stops: StopsService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly notifications: NotificationsService,
    private readonly packs: TripPacksService,
    private readonly referrals: ReferralsService,
    private readonly connections: ConnectionsService,
    private readonly walkIns: WalkInsService,
  ) {}

  /** Holds the seats for `BOOKING_HOLD_MINUTES`; payment confirms the booking. */
  async create(
    auth: Actor,
    input: CreateBookingRequest,
    meta: RequestMeta,
    /** Booked by an "abono semanal" (ADR-057): the pack may hold a week of bookings. */
    options: { week?: boolean } = {},
  ): Promise<Booking> {
    const passengerCount = input.passengers.length;
    if (!passengerCount || passengerCount > MAX_SEATS_PER_BOOKING) {
      throw invalid(`Book between 1 and ${MAX_SEATS_PER_BOOKING} seats`);
    }
    // Check retries before current route availability: an existing purchase must remain
    // recoverable even if the operator later pauses the route or schedule.
    const replay = await this.replayOf(auth.user.id, input);
    if (replay) return replay;
    await this.stops.assertServed([input.fromStopId, input.toStopId]);

    const context = await this.trips.resolve(
      input.scheduleId,
      input.serviceDate,
      input.fromStopId,
      input.toStopId,
    );
    // Frequency service (ADR-032): an open ticket for the day, numbered here; no seat to choose.
    const open = context.schedule.headwayMinutes !== null;
    const chosen = input.passengers.map((p) => p.seatNumber?.trim().toUpperCase() ?? '');
    if (open && chosen.some(Boolean)) {
      throw invalid('This service sells open tickets: leave seatNumber out');
    }
    if (!open) {
      if (chosen.some((seat) => !seat)) throw invalid('Choose a seat for each passenger');
      if (new Set(chosen).size !== chosen.length) {
        throw invalid('Each seat can be chosen only once');
      }
    }
    // Two seats cannot go to the same person: the same document twice is a typing mistake or a
    // way to stack seats under one identity (also checked by the forms, ADR-184).
    const documents = input.passengers.map(
      (p) => `${p.documentType}:${p.documentNumber.replace(/[\s.-]/g, '').toUpperCase()}`,
    );
    if (new Set(documents).size !== documents.length) {
      throw invalid('Each passenger needs their own document number');
    }
    // The line said the route is not running (ADR-058).
    if (context.route.serviceNotice) {
      throw conflict('This route is not running right now', 'SERVICE_SUSPENDED');
    }
    if (!context.fare)
      throw conflict('This trip cannot be booked online yet', 'DEPARTURE_NOT_BOOKABLE');
    if (!isBookable(context))
      throw conflict('This departure has already left', 'DEPARTURE_NOT_BOOKABLE');
    const fare = context.fare;
    const packId = input.tripPackId ?? null;
    if (packId) await this.assertPackFits(auth.user.id, packId, context, options.week ?? false);
    // Paying the free seats too (ADR-219): only where the line allows it, and always with money.
    const buyEmpty = input.buyEmptySeats === true;
    if (buyEmpty && (open || !context.schedule.allowEmptySeats)) {
      throw conflict(
        'This departure does not allow paying for the empty seats',
        'EMPTY_SEATS_NOT_ALLOWED',
      );
    }
    if (buyEmpty && packId) {
      throw conflict(
        'Empty seats are paid online, not with a trip pack',
        'EMPTY_SEATS_NEED_PAYMENT',
      );
    }

    // Minors (ADR-247): a birth date only matters under 18; an adult's is not kept.
    const tripDay = new Date(context.occurrence.departsAt);
    for (const p of input.passengers) {
      if (!p.birthDate) continue;
      const age = ageOn(p.birthDate, tripDay);
      if (Number.isNaN(age) || age < 0) throw invalid('birthDate is not a valid birth date');
      if (age >= MINOR_AGE) p.birthDate = undefined;
    }
    const minorStop = minorsProblem(input.passengers, tripDay, input.minorAuthorization === true);
    if (minorStop === 'MINOR_TOO_YOUNG_ALONE') {
      throw conflict('A child under 12 must travel with an adult', minorStop);
    }
    if (minorStop === 'MINOR_NEEDS_AUTHORIZATION') {
      throw conflict('A minor travelling without an adult needs an authorization', minorStop);
    }

    // Three independent queries, asked together instead of one after the other.
    const [[{ active }], holdMinutes, serviceFeeRate] = (await Promise.all([
      this.database.db
        .select({ active: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, auth.user.id),
            eq(bookings.status, 'held'),
            gt(bookings.expiresAt, sql`now()`),
          ),
        ),
      holdMinutesFor(this.database.db, input.fromStopId, this.config.get('BOOKING_HOLD_MINUTES')),
      // The platform's service fee goes on top of the fares (ADR-029), frozen with the hold. A trip
      // pack already paid the platform: no fee on top (ADR-035).
      packId
        ? Promise.resolve('0.00')
        : commissionFor(this.database.db, context.operator.id, input.fromStopId),
    ])) as [[{ active: number }], number, string];
    // Holding seats and letting them expire, again and again, keeps others from buying them
    // (ADR-228): after a few in a day the person pays first or waits for them to roll off.
    if (!packId && (await this.expiredHolds(auth.user.id)) >= holdExpiryLimit(auth.user.guest)) {
      await this.audit.record({
        action: 'booking.hold_cooldown',
        actorUserId: auth.user.id,
        targetType: 'user',
        targetId: auth.user.id,
        ip: meta.ip,
      });
      throw conflict('Too many holds expired unpaid today', 'HOLD_COOLDOWN');
    }
    // Paying with a pack confirms at once: no hold is left waiting.
    if (!packId && active >= MAX_ACTIVE_HOLDS_PER_USER) {
      throw conflict(
        'Pay or cancel your pending bookings before holding more seats',
        'TOO_MANY_HOLDS',
      );
    }

    // At the door (ADR-054): the route's surcharge per passenger, part of the fare it earns.
    const pickup = input.pickup ?? null;
    const surcharge = pickup ? context.route.doorPickupSurcharge : null;
    if (pickup && surcharge === null) {
      throw invalid('This route does not pick passengers up at their door');
    }
    if (pickup && packId) throw invalid('A door pickup is paid with money, not with a trip pack');
    const unitFare = surcharge ? fromCents(cents(fare.amount) + cents(surcharge)) : fare.amount;
    const fares = fromCents(cents(unitFare) * passengerCount);
    let booking: BookingRow | undefined;
    for (let attempt = 0; !booking && attempt < 5; attempt++) {
      try {
        booking = await this.database.db.transaction(async (tx) => {
          // The cap again, now that nothing else can book for this person at the same time (the
          // check above only rejects early): two requests sent together cannot both slip under it.
          if (!packId) {
            await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${auth.user.id}))`);
            const [counted] = await tx
              .select({ holding: count() })
              .from(bookings)
              .where(
                and(
                  eq(bookings.userId, auth.user.id),
                  eq(bookings.status, 'held'),
                  gt(bookings.expiresAt, sql`now()`),
                ),
              );
            if ((counted?.holding ?? 0) >= MAX_ACTIVE_HOLDS_PER_USER) {
              throw conflict(
                'Pay or cancel your pending bookings before holding more seats',
                'TOO_MANY_HOLDS',
              );
            }
          }
          if (buyEmpty && (await hasOpenEmptySeatsHold(tx, auth.user.id))) {
            throw conflict(
              'Pay or cancel your pending empty-seats booking first',
              'EMPTY_SEATS_HOLD_PENDING',
            );
          }
          const trip = await this.trips.getOrCreate(tx, context);
          const [lockedTrip] = await tx
            .select()
            .from(trips)
            .where(eq(trips.id, trip.id))
            .for('update');
          if (!lockedTrip || lockedTrip.status !== 'scheduled')
            throw conflict('This departure was cancelled', 'DEPARTURE_NOT_BOOKABLE');
          if (this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') && !lockedTrip.confirmedAt)
            throw conflict(
              'The carrier has not confirmed this departure yet',
              'DEPARTURE_NOT_CONFIRMED',
            );
          if (lockedTrip.vehicleId) {
            const [assignedVehicle] = await tx
              .select({ availability: vehicles.availability, active: vehicles.active })
              .from(vehicles)
              .where(eq(vehicles.id, lockedTrip.vehicleId))
              .for('share');
            if (!assignedVehicle?.active || assignedVehicle.availability !== 'available')
              throw conflict('The assigned vehicle is not available', 'VEHICLE_UNAVAILABLE');
          }
          await expireHolds(tx, { tripId: trip.id });
          // Seats other people are filling in the form for (ADR-175); the caller's own picks pass.
          if (!open) {
            const others = new Set(await picksOfOthers(tx, trip.id, input.pickToken ?? null));
            if (chosen.some((seat) => others.has(seat))) {
              throw conflict('One of the seats was just taken, choose another', 'SEAT_TAKEN');
            }
          }
          const valid = seatNumbersOf(trip);
          const seats = open
            ? await this.freeTicketNumbers(tx, trip.id, valid, passengerCount)
            : chosen;
          const unknown = seats.find((seat) => !valid.has(seat));
          if (unknown) throw invalid(`Seat ${unknown} does not exist on this vehicle`);
          // The free seats of this stretch, counted now that the trip is locked (ADR-219): the price
          // is frozen with the hold, and the buyer must have seen it (`expectedEmptyFares`).
          let emptySeatNumbers: string[] = [];
          let emptyCents = 0;
          if (buyEmpty) {
            const busy = await tx
              .select({ seatNumber: bookingPassengers.seatNumber })
              .from(bookingPassengers)
              .innerJoin(
                bookings,
                and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()),
              )
              .where(
                and(
                  eq(bookingPassengers.tripId, trip.id),
                  eq(bookingPassengers.active, true),
                  overlapsSegment(context.fromSequence, context.toSequence),
                ),
              );
            const picked = await picksOfOthers(tx, trip.id, input.pickToken ?? null);
            emptySeatNumbers = emptySeatsOf(valid, [
              ...busy.map((b) => b.seatNumber),
              ...picked,
              ...seats,
            ]);
            if (!emptySeatNumbers.length) {
              throw conflict('No empty seats are left on this departure', 'EMPTY_SEATS_NONE_LEFT');
            }
            const percent =
              context.schedule.emptySeatsPercent ?? (await defaultEmptySeatsPercent(tx));
            emptyCents = emptySeatCents(cents(fare.amount), percent) * emptySeatNumbers.length;
            if (input.expectedEmptyFares && cents(input.expectedEmptyFares) !== emptyCents) {
              throw conflict('The empty seats changed: reload the price', 'RELOAD_AND_RETRY');
            }
          }
          const faresAll = fromCents(cents(fares) + emptyCents);
          const priced = withServiceFee(faresAll, serviceFeeRate);
          if (packId) {
            const [same] = await tx
              .select({ id: bookings.id })
              .from(bookings)
              .where(
                and(
                  eq(bookings.tripId, trip.id),
                  eq(bookings.tripPackId, packId),
                  eq(bookings.status, 'confirmed'),
                ),
              );
            if (same) {
              throw conflict(
                'You already have a booking with this trip pack on this departure',
                'TRIP_PACK_ONE_PER_DEPARTURE',
              );
            }
            const spent = await this.packs.spend(
              tx,
              auth.user.id,
              packId,
              seats.length,
              new Date(context.occurrence.departsAt),
            );
            if (!spent) {
              throw conflict(
                'The trip pack has not enough trips left or expires before this departure',
                'TRIP_PACK_EXHAUSTED',
              );
            }
          }

          // An invitation waiver (ADR-113) takes the service fee off this booking.
          const credit = packId ? null : await this.referrals.reserve(tx, auth.user.id);
          const waived = credit !== null && Number(serviceFeeRate) > 0;
          const { fee: serviceFee, total } = waived ? withServiceFee(faresAll, '0.00') : priced;
          const feeRate = waived ? '0.00' : serviceFeeRate;
          const [row] = await tx
            .insert(bookings)
            .values({
              code: bookingCode(),
              idempotencyKey: input.idempotencyKey ?? null,
              tripId: trip.id,
              userId: auth.user.id,
              fromStopId: input.fromStopId,
              toStopId: input.toStopId,
              departsAt: new Date(context.occurrence.departsAt),
              // An open ticket is valid until the last unit of the day arrives.
              arrivesAt: new Date(context.occurrence.lastArrivesAt ?? context.occurrence.arrivesAt),
              fareAmount: unitFare,
              pickupReference: pickup?.reference.trim() ?? null,
              pickupLatitude: pickup?.latitude ?? null,
              pickupLongitude: pickup?.longitude ?? null,
              pickupSurcharge: surcharge,
              totalAmount: total,
              emptySeats: emptySeatNumbers.length,
              contactPhone: input.contactPhone?.replace(/[^\d+]/g, '') || null,
              minorAuthorization:
                input.minorAuthorization === true && input.passengers.some((p) => p.birthDate),
              serviceFee,
              serviceFeeRate: feeRate,
              currency: fare.currency,
              ...(packId
                ? { status: 'confirmed' as const, confirmedAt: new Date(), tripPackId: packId }
                : {
                    expiresAt: sql`now() + make_interval(mins => ${
                      buyEmpty ? Math.min(holdMinutes, EMPTY_SEATS_HOLD_MINUTES) : holdMinutes
                    })`,
                  }),
            })
            .returning();
          if (waived) await this.referrals.attach(tx, credit, row!.id);
          // The partial unique index on (trip, seat) rejects seats another booking holds.
          const pins = await this.freePins(tx, trip.id, passengerCount);
          await tx.insert(bookingPassengers).values(
            input.passengers.map((passenger, index) => ({
              pin: pins[index]!,
              bookingId: row!.id,
              tripId: trip.id,
              seatNumber: seats[index]!,
              // Only the stretch between the stops is taken; an open ticket covers the day.
              ...(open
                ? WHOLE_TRIP
                : { fromSequence: context.fromSequence, toSequence: context.toSequence }),
              firstName: passenger.firstName.trim(),
              lastName: passenger.lastName.trim(),
              documentType: passenger.documentType,
              documentNumber: passenger.documentNumber.replace(/[\s.-]/g, '').toUpperCase(),
              birthDate: passenger.birthDate ?? null,
            })),
          );
          if (emptySeatNumbers.length) {
            // Free seats paid for (ADR-219): they take the seat for the stretch, but are no person.
            await tx.insert(bookingPassengers).values(
              emptySeatNumbers.map((seatNumber) => ({
                bookingId: row!.id,
                tripId: trip.id,
                seatNumber,
                kind: 'empty' as const,
                fromSequence: context.fromSequence,
                toSequence: context.toSequence,
                firstName: 'Puesto',
                lastName: 'pagado',
                documentType: 'V' as const,
                documentNumber: 'PUESTO-PAGADO',
              })),
            );
          }
          // A journey with a change: link this leg to the one before or after it (ADR-201).
          row!.connectsFromBookingId = await this.connections.link(tx, row!);
          // The operator earns its normal fare for each trip used; the platform collected (ADR-028).
          if (packId) await recordEarning(tx, row!.id, 'platform', 'trip_pack');
          // The seats are now held by the booking: the picks are no longer needed.
          if (input.pickToken) {
            await tx
              .delete(seatPicks)
              .where(and(eq(seatPicks.tripId, trip.id), eq(seatPicks.holder, input.pickToken)));
          }
          return row!;
        });
      } catch (error) {
        const constraint = uniqueViolation(error);
        // Two open tickets numbered at once, or the same PIN drawn at once: try again.
        if (constraint === 'booking_passengers_active_seat_key' && open) continue;
        if (constraint === 'booking_passengers_active_pin_key') continue;
        if (constraint === 'retry') continue;
        if (constraint === 'booking_passengers_active_seat_key') {
          throw conflict('One of the seats was just taken, choose another', 'SEAT_TAKEN');
        }
        if (constraint === 'bookings_idempotency_key') {
          // Two copies of the same attempt raced: the other one made the booking.
          const winner = await this.replayOf(auth.user.id, input);
          if (winner) return winner;
          continue;
        }
        if (constraint !== 'bookings_code_key') throw error;
        // Code collision: retry with a new code.
      }
    }
    if (!booking && open) {
      throw conflict('Many tickets were sold at once, try again', 'RELOAD_AND_RETRY');
    }
    if (!booking) throw new Error('Could not generate a unique booking code');
    await this.audit.record({
      action: packId ? 'booking.paid_with_trip_pack' : 'booking.held',
      actorUserId: auth.user.id,
      targetType: 'booking',
      targetId: booking.id,
      ip: meta.ip,
      metadata: {
        tripId: booking.tripId,
        seats: passengerCount,
        emptySeats: buyEmpty ? booking.emptySeats : undefined,
        open,
        tripPackId: packId ?? undefined,
      },
    });
    if (packId) {
      const bookingId = booking.id;
      this.notifications.later(async () => {
        const notice = await this.notifications.booking(bookingId);
        return {
          kind: 'payment_confirmed',
          userIds: [notice.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'bookingId', id: bookingId },
          text: (m, locale) =>
            m.paymentConfirmed(notice.code, notice.route, departureText(notice.departsAt, locale)),
        };
      });
    }
    return (await this.toBookings([booking]))[0]!;
  }

  /**
   * The booking a purchase attempt already made (ADR-183). One that no longer holds seats
   * (expired or cancelled) frees its key, so going back and trying again buys normally.
   */
  private async replayOf(userId: string, input: CreateBookingRequest): Promise<Booking | null> {
    const key = input.idempotencyKey;
    if (!key) return null;
    const [prior] = await this.database.db
      .select({
        booking: bookings,
        scheduleId: trips.scheduleId,
        serviceDate: trips.serviceDate,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(and(eq(bookings.userId, userId), eq(bookings.idempotencyKey, key)))
      .limit(1);
    if (!prior) return null;
    const activeHold =
      prior.booking.status === 'held' &&
      prior.booking.expiresAt !== null &&
      prior.booking.expiresAt.getTime() > Date.now();
    if (prior.booking.status !== 'confirmed' && !activeHold) {
      // Release passengers and seats using the same expiry path as normal booking reads.
      const stillExpired =
        prior.booking.status === 'held' ? lte(bookings.expiresAt, sql`now()`) : undefined;
      await this.database.db.transaction(async (tx) => {
        if (prior.booking.status === 'held') {
          await expireHolds(tx, { tripId: prior.booking.tripId });
        }
        // Clear only the version we inspected: a concurrent payment/hold extension must win.
        await tx
          .update(bookings)
          .set({ idempotencyKey: null })
          .where(
            and(
              eq(bookings.id, prior.booking.id),
              eq(bookings.idempotencyKey, key),
              eq(
                bookings.status,
                prior.booking.status === 'held' ? 'expired' : prior.booking.status,
              ),
              stillExpired,
            ),
          );
      });
      return null;
    }

    const same =
      prior.scheduleId === input.scheduleId &&
      prior.serviceDate === input.serviceDate &&
      prior.booking.fromStopId === input.fromStopId &&
      prior.booking.toStopId === input.toStopId &&
      prior.booking.tripPackId === (input.tripPackId ?? null) &&
      prior.booking.contactPhone === (input.contactPhone?.replace(/[^\d+]/g, '') || null) &&
      prior.booking.pickupReference === (input.pickup?.reference.trim() || null) &&
      prior.booking.pickupLatitude === (input.pickup?.latitude ?? null) &&
      prior.booking.pickupLongitude === (input.pickup?.longitude ?? null);
    if (!same) {
      throw ApiException.conflict('This idempotency key was already used for a different purchase');
    }

    const passengers = await this.database.db
      .select()
      .from(bookingPassengers)
      .where(
        and(
          eq(bookingPassengers.bookingId, prior.booking.id),
          eq(bookingPassengers.kind, 'person'),
        ),
      );
    const requested = input.passengers
      .map((p) => ({
        seat: p.seatNumber?.trim().toUpperCase() ?? null,
        firstName: p.firstName.trim(),
        lastName: p.lastName.trim(),
        documentType: p.documentType,
        documentNumber: p.documentNumber.replace(/[\s.-]/g, '').toUpperCase(),
      }))
      .sort((a, b) => a.documentNumber.localeCompare(b.documentNumber));
    const stored = passengers
      .map((p) => ({
        seat: p.seatNumber,
        firstName: p.firstName.trim(),
        lastName: p.lastName.trim(),
        documentType: p.documentType,
        documentNumber: p.documentNumber.replace(/[\s.-]/g, '').toUpperCase(),
      }))
      .sort((a, b) => a.documentNumber.localeCompare(b.documentNumber));
    const samePassengers =
      requested.length === stored.length &&
      requested.every((p, i) => {
        const saved = stored[i]!;
        return (
          p.documentNumber === saved.documentNumber &&
          p.documentType === saved.documentType &&
          p.firstName === saved.firstName &&
          p.lastName === saved.lastName &&
          (p.seat === null || p.seat === saved.seat)
        );
      });
    if (!samePassengers) {
      throw ApiException.conflict(
        'This idempotency key was already used for a different passenger list',
      );
    }
    return (await this.toBookings([prior.booking]))[0]!;
  }

  async listMine(userId: string, page: HistoryPageQuery = {}): Promise<Booking[]> {
    await expireHolds(this.database.db, { userId });
    const rows = await this.database.db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          page.before ? lt(bookings.createdAt, new Date(page.before)) : undefined,
        ),
      )
      .orderBy(desc(bookings.createdAt))
      .limit(page.limit ?? 50);
    return this.toBookings(rows);
  }

  /** The trip of one of the passenger's bookings (404 for anyone else's): what its stream follows. */
  async tripIdOfMine(userId: string, bookingId: string): Promise<string> {
    return (await this.requireMine(userId, bookingId)).tripId;
  }

  async getMine(userId: string, bookingId: string): Promise<Booking> {
    return (await this.toBookings([await this.requireMine(userId, bookingId)]))[0]!;
  }

  /**
   * Support (platform staff): a booking by its code (`VTP-7K3QXA`, `7k3qxa` or `vtp7k3qxa`), with the
   * passenger's contact. Every lookup is audited: it shows personal data.
   */
  async findByCode(rawCode: string, actor: Actor, meta: RequestMeta): Promise<AdminBookingLookup> {
    const code = normalizeBookingCode(rawCode);
    const [row] = code
      ? await this.database.db
          .select({ booking: bookings, user: users })
          .from(bookings)
          .innerJoin(users, eq(users.id, bookings.userId))
          .where(eq(bookings.code, code))
      : [];
    if (!row) throw notFound();
    await this.audit.record({
      action: 'booking.looked_up',
      actorUserId: actor.user.id,
      targetType: 'booking',
      targetId: row.booking.id,
      ip: meta.ip,
    });
    const [booking] = await this.toBookings([row.booking]);
    return {
      booking: booking!,
      customer: {
        name: [row.user.firstName, row.user.lastName].filter(Boolean).join(' ') || null,
        email: row.user.email,
        phone: row.user.phone ?? row.booking.contactPhone,
      },
    };
  }

  /**
   * A paid booking of one of this company's trips, with its tickets, for the counter to print
   * (ADR-266). Every print is audited, so a reprint of a cash ticket leaves a trace.
   */
  async forCounter(
    organizationId: string,
    rawCode: string,
    actor: Actor,
    meta: RequestMeta,
  ): Promise<Booking> {
    const code = normalizeBookingCode(rawCode);
    const [row] = code
      ? await this.database.db
          .select({ booking: bookings })
          .from(bookings)
          .innerJoin(trips, eq(trips.id, bookings.tripId))
          .where(and(eq(bookings.code, code), eq(trips.organizationId, organizationId)))
      : [];
    if (!row) throw notFound();
    if (row.booking.status !== 'confirmed') {
      throw ApiException.conflict('Solo se imprimen boletos de reservas pagadas.');
    }
    await this.audit.record({
      action: 'booking.ticket_printed',
      actorUserId: actor.user.id,
      targetType: 'booking',
      targetId: row.booking.id,
      ip: meta.ip,
      metadata: { organizationId },
    });
    const [booking] = await this.toBookings([row.booking]);
    return booking!;
  }

  /** The lowest ticket numbers of the day nobody holds, or 409 when the day is sold out. */
  private async freeTicketNumbers(
    tx: Transaction,
    tripId: string,
    valid: Set<string>,
    count: number,
  ): Promise<string[]> {
    const taken = new Set(
      (
        await tx
          .select({ seatNumber: bookingPassengers.seatNumber })
          .from(bookingPassengers)
          .where(and(eq(bookingPassengers.tripId, tripId), eq(bookingPassengers.active, true)))
      ).map((row) => row.seatNumber),
    );
    const free = [...valid].filter((n) => !taken.has(n)).sort(compareSeats);
    if (free.length < count) {
      throw conflict('There are no tickets left for this day', 'DEPARTURE_NOT_BOOKABLE');
    }
    return free.slice(0, count);
  }

  /**
   * "Abono semanal" (ADR-057): books Monday to Friday of a week with one of the passenger's trip
   * packs, on the same departure (and, optionally, the same return), each day a normal booking
   * paid with the pack. Keeps the first seat it gets when it is free on the next days. A day that
   * cannot be booked (no departure, no seat, pack exhausted) is reported, never fatal.
   */
  async bookWeek(
    auth: Actor,
    packId: string,
    input: BookWeekRequest,
    meta: RequestMeta,
    today = todayInVenezuela(),
  ): Promise<BookWeekResult> {
    const [pack] = await this.database.db
      .select({ status: tripPacks.status })
      .from(tripPacks)
      .where(and(eq(tripPacks.id, packId), eq(tripPacks.userId, auth.user.id)));
    if (!pack) throw notFound('Trip pack not found');
    if (pack.status !== 'active') {
      throw conflict('Pay the trip pack before booking with it', 'TRIP_PACK_EXHAUSTED');
    }
    const weekStart = input.weekStart ?? nextMonday(today);
    const monday = new Date(`${weekStart}T12:00:00Z`);
    if (
      Number.isNaN(monday.getTime()) ||
      monday.getUTCDay() !== 1 ||
      weekStart <= today ||
      weekStart > addDays(today, 14)
    ) {
      throw invalid('Choose the Monday of one of the next two weeks');
    }
    const legs = [
      ['outbound', input.outbound] as const,
      ...(input.return ? [['return', input.return] as const] : []),
    ];
    const kept = new Map<string, string>();
    const result: BookWeekResult = { weekStart, booked: [], failed: [] };
    for (let day = 0; day < 5; day++) {
      const date = addDays(weekStart, day);
      for (const [leg, trip] of legs) {
        const fail = (reason: string) => result.failed.push({ date, leg, reason });
        const availability = await this.trips
          .availability(trip.scheduleId, date, trip.fromStopId, trip.toStopId)
          .catch(() => null);
        if (!availability || !availability.bookable) {
          fail('NO_DEPARTURE');
          continue;
        }
        const open = availability.headwayMinutes !== null;
        let seat: string | undefined;
        if (!open) {
          const taken = new Set(availability.takenSeats);
          const seats = availability.layout
            ? availability.layout.seats.map((s) => s.number)
            : Array.from({ length: availability.capacity }, (_, i) => String(i + 1));
          seat = kept.get(leg);
          if (!seat || taken.has(seat))
            seat = seats.filter((n) => !taken.has(n)).sort(compareSeats)[0];
          if (!seat) {
            fail('SEAT_TAKEN');
            continue;
          }
        }
        try {
          const booking = await this.create(
            auth,
            {
              scheduleId: trip.scheduleId,
              serviceDate: date,
              fromStopId: trip.fromStopId,
              toStopId: trip.toStopId,
              passengers: [{ ...input.passenger, ...(seat ? { seatNumber: seat } : {}) }],
              tripPackId: packId,
            },
            meta,
            { week: true },
          );
          const seatNumber = booking.passengers[0]!.seatNumber;
          if (!open && !kept.has(leg)) kept.set(leg, seatNumber);
          result.booked.push({ date, leg, bookingId: booking.id, seatNumber });
        } catch (error) {
          if (!(error instanceof ApiException)) throw error;
          fail(error.reason ?? error.code);
        }
      }
    }
    return result;
  }

  /**
   * A backup car (ADR-055): moves held and paid bookings of a departure to another departure of
   * the same route and day. Each passenger keeps their seat (and PIN) when free there, else takes
   * the next free one; nobody pays again and the price stays as paid. Passengers who boarded, or
   * whose stops the new departure does not serve, stay where they are.
   */
  /** Stops one account from cancelling or moving departures in bulk (a limit shared by instances). */
  private async assertDispatchPace(actorUserId: string): Promise<void> {
    const since = new Date(Date.now() - DISPATCH_ACTIONS_WINDOW_MS);
    const [recent] = await this.database.db
      .select({ n: count() })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.actorUserId, actorUserId),
          inArray(auditEvents.action, DISPATCH_PACE_ACTIONS),
          gt(auditEvents.createdAt, since),
        ),
      );
    if (isOverDispatchPace(recent?.n ?? 0)) {
      throw new ApiException(
        'RATE_LIMITED',
        'Too many cancellations or moves in a short time; try again in a few minutes',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async moveToDeparture(
    organizationId: string,
    input: MovePassengersRequest,
    actor: Actor,
    meta: RequestMeta,
  ): Promise<MovePassengersResult> {
    await this.assertDispatchPace(actor.user.id);
    const [source] = await this.database.db
      .select()
      .from(trips)
      .where(and(eq(trips.id, input.fromTripId), eq(trips.organizationId, organizationId)));
    if (!source) throw notFound();
    if (source.departedAt) {
      throw conflict('This departure already left', 'DEPARTURE_NOT_BOOKABLE');
    }
    const [target] = await this.database.db
      .select({ routeId: routeSchedules.routeId })
      .from(routeSchedules)
      .where(eq(routeSchedules.id, input.scheduleId));
    if (!target || target.routeId !== source.routeId || input.serviceDate !== source.serviceDate) {
      throw invalid('Choose another departure of the same route and day');
    }
    if (input.scheduleId === source.scheduleId) throw invalid('Choose another departure');

    const skipped: MovePassengersResult['skipped'] = [];
    const movedIds: string[] = [];
    let targetTrip: TripRow | undefined;
    await this.database.db.transaction(async (tx) => {
      await expireHolds(tx, { tripId: source.id });
      const candidates = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.tripId, source.id),
            inArray(bookings.status, ['held', 'confirmed']),
            input.bookingIds?.length ? inArray(bookings.id, input.bookingIds) : undefined,
          ),
        )
        .orderBy(asc(bookings.createdAt));
      for (const booking of candidates) {
        const passengers = await tx
          .select()
          .from(bookingPassengers)
          .where(
            and(eq(bookingPassengers.bookingId, booking.id), eq(bookingPassengers.active, true)),
          )
          .orderBy(asc(bookingPassengers.seatNumber));
        if (passengers.some((p) => p.boardedAt)) {
          skipped.push({ bookingCode: booking.code, reason: 'boarded' });
          continue;
        }
        if (booking.emptySeats > 0) {
          // The paid empty seats belong to this car and departure (ADR-219): they do not move.
          skipped.push({ bookingCode: booking.code, reason: 'empty_seats' });
          continue;
        }
        const context = await this.trips
          .resolve(input.scheduleId, input.serviceDate, booking.fromStopId, booking.toStopId)
          .catch(() => null);
        if (!context) {
          skipped.push({ bookingCode: booking.code, reason: 'not_served' });
          continue;
        }
        targetTrip ??= await this.trips.getOrCreate(tx, context);
        const [lockedTargetTrip] = await tx
          .select()
          .from(trips)
          .where(eq(trips.id, targetTrip.id))
          .for('update');
        if (!lockedTargetTrip) {
          throw conflict('The other departure was not found', 'DEPARTURE_NOT_BOOKABLE');
        }
        targetTrip = lockedTargetTrip;
        if (
          targetTrip.status !== 'scheduled' ||
          targetTrip.departedAt ||
          (this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') && !targetTrip.confirmedAt)
        ) {
          throw conflict(
            'The other departure is not confirmed and cannot take passengers',
            'DEPARTURE_NOT_BOOKABLE',
          );
        }
        if (targetTrip.vehicleId) {
          const [targetVehicle] = await tx
            .select({ availability: vehicles.availability, active: vehicles.active })
            .from(vehicles)
            .where(eq(vehicles.id, targetTrip.vehicleId))
            .for('share');
          if (!targetVehicle?.active || targetVehicle.availability !== 'available')
            throw conflict('The other departure vehicle is unavailable', 'VEHICLE_UNAVAILABLE');
        }
        await expireHolds(tx, { tripId: targetTrip.id });
        const takenRows = await tx
          .select({
            seatNumber: bookingPassengers.seatNumber,
            pin: bookingPassengers.pin,
            fromSequence: bookingPassengers.fromSequence,
            toSequence: bookingPassengers.toSequence,
          })
          .from(bookingPassengers)
          .where(
            and(eq(bookingPassengers.tripId, targetTrip.id), eq(bookingPassengers.active, true)),
          );
        const takenSeats = new Set(
          takenRows
            .filter(
              (r) => r.fromSequence < context.toSequence && r.toSequence > context.fromSequence,
            )
            .map((r) => r.seatNumber),
        );
        const takenPins = new Set(takenRows.map((r) => r.pin));
        const free = [...seatNumbersOf(targetTrip)]
          .filter((seat) => !takenSeats.has(seat))
          .sort(compareSeats);
        const open = context.schedule.headwayMinutes !== null;
        for (const passenger of passengers) {
          // Same seat if free (never on open tickets, numbered in order), else the first free one.
          const seat =
            !open && free.includes(passenger.seatNumber) ? passenger.seatNumber : free[0];
          if (!seat) throw conflict('The other departure has not enough seats', 'SEAT_TAKEN');
          free.splice(free.indexOf(seat), 1);
          let pin = passenger.pin;
          while (pin === null || takenPins.has(pin)) {
            pin = String(randomInt(PIN_SPACE)).padStart(4, '0');
          }
          takenPins.add(pin);
          await tx
            .update(bookingPassengers)
            .set({ tripId: targetTrip.id, seatNumber: seat, pin })
            .where(eq(bookingPassengers.id, passenger.id));
        }
        await tx
          .update(bookings)
          .set({
            tripId: targetTrip.id,
            departsAt: new Date(context.occurrence.departsAt),
            arrivesAt: new Date(context.occurrence.lastArrivesAt ?? context.occurrence.arrivesAt),
          })
          .where(eq(bookings.id, booking.id));
        movedIds.push(booking.id);
      }
    });
    if (!targetTrip && !movedIds.length && !skipped.length) {
      throw invalid('There are no passengers to move');
    }
    await this.audit.record({
      action: 'trip.passengers_moved',
      actorUserId: actor.user.id,
      targetType: 'trip',
      targetId: source.id,
      ip: meta.ip,
      metadata: { organizationId, toTripId: targetTrip?.id, moved: movedIds.length },
    });
    for (const bookingId of movedIds) {
      this.notifications.later(async () => {
        const booking = await this.notifications.booking(bookingId);
        const [row] = await this.database.db
          .select({ userId: bookings.userId, plate: vehicles.plate })
          .from(bookings)
          .innerJoin(trips, eq(trips.id, bookings.tripId))
          .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
          .where(eq(bookings.id, bookingId));
        if (!row) return null;
        return {
          kind: 'booking_moved',
          userIds: [row.userId],
          app: 'passenger',
          reference: { key: 'bookingId', id: bookingId },
          text: (m, locale) =>
            m.bookingMoved(
              booking.code,
              booking.route,
              departureText(booking.departsAt, locale),
              row.plate,
            ),
        };
      });
    }
    return { tripId: targetTrip?.id ?? source.id, moved: movedIds.length, skipped };
  }

  /**
   * Random 4-digit PINs not used by the departure's active tickets (ADR-052). Two bookings drawing
   * the same PIN at once hit the partial unique index and the booking is tried again.
   */
  private async freePins(tx: Transaction, tripId: string, count: number): Promise<string[]> {
    const taken = new Set(
      (
        await tx
          .select({ pin: bookingPassengers.pin })
          .from(bookingPassengers)
          .where(and(eq(bookingPassengers.tripId, tripId), eq(bookingPassengers.active, true)))
      ).map((row) => row.pin),
    );
    if (taken.size + count > PIN_SPACE / 2) {
      throw conflict('There are no tickets left for this day', 'DEPARTURE_NOT_BOOKABLE');
    }
    const pins: string[] = [];
    while (pins.length < count) {
      const pin = String(randomInt(PIN_SPACE)).padStart(4, '0');
      if (!taken.has(pin)) {
        taken.add(pin);
        pins.push(pin);
      }
    }
    return pins;
  }

  /**
   * Who the service-fee invoice is for (ADR-031): another name, or `null` for the first passenger.
   * Allowed until the invoice is issued.
   */
  async setBilling(
    userId: string,
    bookingId: string,
    billing: InvoiceBuyer | null,
  ): Promise<Booking> {
    await this.requireMine(userId, bookingId);
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          billingName: billing?.name.trim() ?? null,
          billingIdType: billing?.idType ?? null,
          billingIdNumber: billing?.idNumber.trim().toUpperCase() ?? null,
          billingAddress: billing?.address?.trim() || null,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId));
      await applyBilling(tx, bookingId);
    });
    return this.getMine(userId, bookingId);
  }

  /** What cancelling a paid booking now would refund, per the operator's policy (ADR-025). */
  async cancellationQuote(userId: string, bookingId: string): Promise<CancellationQuote> {
    const booking = await this.requireMine(userId, bookingId);
    if (booking.status !== 'confirmed')
      throw conflict('Only paid bookings have a refund quote', 'BOOKING_NOT_CANCELLABLE');
    return (await this.quote(this.database.db, booking)).quote;
  }

  /** Unpaid holds of the person that expired in the last day. */
  private async expiredHolds(userId: string): Promise<number> {
    const [row] = await this.database.db
      .select({ n: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.status, 'expired'),
          isNull(bookings.confirmedAt),
          gt(bookings.createdAt, new Date(Date.now() - ABUSE_HOLD_WINDOW_HOURS * 3_600_000)),
        ),
      );
    return row?.n ?? 0;
  }

  /** Boarded trips and cash no-shows of a passenger, and whether their phone is verified. */
  private async cashHistory(userId: string) {
    const [completed] = await this.database.db
      .select({ n: sql<number>`count(distinct ${bookingPassengers.bookingId})::int` })
      .from(bookingPassengers)
      .innerJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
      .where(and(eq(bookings.userId, userId), sql`${bookingPassengers.boardedAt} is not null`));
    const [missed] = await this.database.db
      .select({ n: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
          eq(bookings.payOnBoarding, true),
          isNull(bookings.cashCollectedAt),
          lt(bookings.arrivesAt, new Date()),
          gt(bookings.arrivesAt, new Date(Date.now() - 90 * 86_400_000)),
        ),
      );
    const [user] = await this.database.db
      .select({ phoneVerifiedAt: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const completedTrips = completed?.n ?? 0;
    const missedCash90d = missed?.n ?? 0;
    return {
      completedTrips,
      missedCash90d,
      tier: passengerTrustTier({ completedTrips, missedCash90d }),
      phoneVerified: Boolean(user?.phoneVerifiedAt),
    };
  }

  /** What the passenger can do about cash reservations now, for the apps to explain (ADR-225). */
  async cashEligibility(auth: Actor): Promise<CashEligibility> {
    const history = await this.cashHistory(auth.user.id);
    const rules = cashRules(history.tier);
    const [open] = await this.database.db
      .select({ n: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, auth.user.id),
          eq(bookings.status, 'confirmed'),
          eq(bookings.payOnBoarding, true),
          isNull(bookings.cashCollectedAt),
          gt(bookings.arrivesAt, new Date()),
        ),
      );
    const openNow = open?.n ?? 0;
    const blockedBy: CashEligibility['blockedBy'] = auth.user.guest
      ? 'ACCOUNT_REQUIRED'
      : history.missedCash90d >= CASH_RESERVATION_NO_SHOW_LIMIT
        ? 'CASH_RESERVATION_BLOCKED'
        : rules.needsVerifiedPhone && !history.phoneVerified
          ? 'CASH_NEEDS_VERIFIED_PHONE'
          : openNow >= rules.openLimit
            ? 'CASH_RESERVATION_LIMIT'
            : null;
    return {
      tier: history.tier,
      completedTrips: history.completedTrips,
      openNow,
      openLimit: rules.openLimit,
      maxSeats: rules.maxSeats,
      phoneVerified: history.phoneVerified,
      blockedBy,
    };
  }

  /**
   * Reserves a held booking without paying: the passenger pays the driver in cash when boarding
   * (ADR-077). At most `CASH_RESERVATIONS_OPEN` open at once, none after
   * `CASH_RESERVATION_NO_SHOW_LIMIT` unboarded ones in the last 90 days, and not in the last
   * `CASH_RESERVATION_CLOSES_HOURS` before the departure. The earning is recorded when the driver
   * validates the ticket.
   */
  async reserveForCash(auth: Actor, bookingId: string, meta: RequestMeta): Promise<Booking> {
    if (auth.user.guest) throw conflict('Create your account first', 'ACCOUNT_REQUIRED');
    const booking = await this.requireMine(auth.user.id, bookingId);
    if (booking.status !== 'held') {
      throw conflict(
        'This booking is no longer waiting for payment',
        'BOOKING_NOT_AWAITING_PAYMENT',
      );
    }
    if (booking.emptySeats > 0) {
      throw conflict('Empty seats are paid online', 'EMPTY_SEATS_NEED_PAYMENT');
    }
    if (booking.departsAt.getTime() - Date.now() < CASH_RESERVATION_CLOSES_HOURS * 3_600_000) {
      throw conflict('Too close to the departure', 'CASH_RESERVATION_TOO_LATE');
    }
    // Progressive verification (ADR-225): what they may do depends on how they have behaved.
    const history = await this.cashHistory(auth.user.id);
    const rules = cashRules(history.tier);
    if (rules.needsVerifiedPhone && !history.phoneVerified) {
      throw conflict('Verify your phone to reserve in cash', 'CASH_NEEDS_VERIFIED_PHONE');
    }
    if (rules.maxSeats !== null) {
      const [seats] = await this.database.db
        .select({ n: count() })
        .from(bookingPassengers)
        .where(
          and(eq(bookingPassengers.bookingId, booking.id), eq(bookingPassengers.kind, 'person')),
        );
      if ((seats?.n ?? 0) > rules.maxSeats) {
        throw conflict(
          'Too many seats for a first cash reservation',
          'CASH_RESERVATION_TOO_MANY_SEATS',
        );
      }
    }
    const confirmed = await this.database.db.transaction(async (tx) => {
      // The passenger's open reservations are counted under a lock on their account row, so two
      // requests at once cannot both pass the limit.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, auth.user.id)).for('update');
      const [open] = await tx
        .select({ n: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, auth.user.id),
            eq(bookings.status, 'confirmed'),
            eq(bookings.payOnBoarding, true),
            isNull(bookings.cashCollectedAt),
            gt(bookings.arrivesAt, new Date()),
          ),
        );
      if ((open?.n ?? 0) >= rules.openLimit) {
        throw conflict('Too many open cash reservations', 'CASH_RESERVATION_LIMIT');
      }
      const [missed] = await tx
        .select({ n: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, auth.user.id),
            eq(bookings.status, 'confirmed'),
            eq(bookings.payOnBoarding, true),
            isNull(bookings.cashCollectedAt),
            lt(bookings.arrivesAt, new Date()),
            gt(bookings.arrivesAt, new Date(Date.now() - 90 * 86_400_000)),
          ),
        );
      if ((missed?.n ?? 0) >= CASH_RESERVATION_NO_SHOW_LIMIT) {
        throw conflict(
          'Cash reservations are blocked after missed ones',
          'CASH_RESERVATION_BLOCKED',
        );
      }
      // A payment still pending on this hold is void now; the booking stays held until confirmed.
      await tx
        .update(payments)
        .set({ status: 'cancelled' })
        .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
      const [row] = await tx
        .update(bookings)
        .set({
          status: 'confirmed',
          confirmedAt: new Date(),
          expiresAt: null,
          payOnBoarding: true,
        })
        .where(and(eq(bookings.id, booking.id), eq(bookings.status, 'held')))
        .returning();
      if (!row) {
        throw conflict(
          'This booking is no longer waiting for payment',
          'BOOKING_NOT_AWAITING_PAYMENT',
        );
      }
      return row;
    });
    await this.audit.record({
      action: 'booking.reserved_for_cash',
      actorUserId: auth.user.id,
      targetType: 'booking',
      targetId: booking.id,
      ip: meta.ip,
    });
    return (await this.toBookings([confirmed]))[0]!;
  }

  /**
   * Cancels a booking and frees its seats. A held one simply goes; a paid one is refunded per the
   * operator's policy (the refund joins the admins' queue) until the bus leaves or someone boards.
   */
  async cancelMine(auth: Actor, bookingId: string, meta: RequestMeta): Promise<Booking> {
    const booking = await this.requireMine(auth.user.id, bookingId);
    if (booking.status !== 'held' && booking.status !== 'confirmed') {
      throw conflict(`A ${booking.status} booking cannot be cancelled`, 'BOOKING_NOT_CANCELLABLE');
    }
    let refundPercent: number | null = null;
    const cancelled = await this.database.db.transaction(async (tx) => {
      // Lock the booking: a payment confirming it, or a second cancel, waits for this one.
      const [locked] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, booking.id))
        .for('update');
      if (locked?.status !== booking.status)
        throw conflict('The booking changed, reload and retry', 'RELOAD_AND_RETRY');
      if (locked.status === 'confirmed') {
        const { quote, payment, fareRefund, feeRefund } = await this.quote(tx, locked);
        if (!quote.cancellable) {
          throw conflict('The bus left or a passenger boarded', 'BOOKING_NOT_CANCELLABLE');
        }
        refundPercent = quote.refundPercent;
        if (locked.tripPackId) {
          // Paid with a pack: the trips go back up to 30 minutes before boarding (ADR-028), and
          // the operator's earning is undone; later, they are lost and the operator keeps it.
          if (quote.tripPack?.tripsBack) {
            await this.packs.giveBack(tx, locked.tripPackId, quote.tripPack.tripsBack);
            await reverseEarning(tx, locked.id);
          }
        }
        if (payment && quote.refund) {
          await tx
            .update(payments)
            .set({
              status: 'refund_due',
              // An excess not yet sent back goes with the cancellation refund (ADR-191).
              refundAmount:
                payment.excessAmount && !payment.excessRefundedAt
                  ? addAmounts(quote.refund.amount, payment.excessAmount)
                  : quote.refund.amount,
            })
            .where(eq(payments.id, payment.id));
        }
        if (!locked.tripPackId && quote.refundPercent > 0) {
          await recordCancellation(tx, locked.id, fareRefund, false, feeRefund);
          await refundFeeInvoice(tx, locked.id, feeRefund);
        }
      }
      const [row] = await tx
        .update(bookings)
        .set({ status: 'cancelled', cancelledAt: new Date(), expiresAt: null })
        .where(eq(bookings.id, locked.id))
        .returning();
      await tx
        .update(bookingPassengers)
        .set({ active: false })
        .where(eq(bookingPassengers.bookingId, locked.id));
      return row!;
    });
    await this.audit.record({
      action: 'booking.cancelled',
      actorUserId: auth.user.id,
      targetType: 'booking',
      targetId: booking.id,
      ip: meta.ip,
      metadata: refundPercent === null ? undefined : { paid: true, refundPercent },
    });
    if (refundPercent !== null) {
      this.notifications.later(async () => {
        const [payment] = await this.database.db
          .select()
          .from(payments)
          .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'refund_due')));
        return {
          kind: 'booking_cancelled',
          userIds: [booking.userId],
          app: 'passenger',
          email: true,
          reference: { key: 'bookingId', id: booking.id },
          text: (m, locale) =>
            m.bookingCancelled(
              booking.code,
              payment?.refundAmount
                ? formatPaymentAmount(payment.refundAmount, payment.currency, locale)
                : null,
            ),
        };
      });
    }
    return (await this.toBookings([cancelled]))[0]!;
  }

  /**
   * The operator cancels one departure before it leaves (creating its trip if nobody booked it,
   * so it also stops being sold). Held bookings are released; paid ones are refunded in full by
   * whoever collected the money, and the platform keeps its commission. Passengers are told.
   */
  async cancelDeparture(
    organizationId: string,
    input: { scheduleId: string; serviceDate: string; reason: string },
    auth: Actor,
    meta: RequestMeta,
  ): Promise<CancelDepartureResult> {
    await this.assertDispatchPace(auth.user.id);
    const reason = input.reason.trim();
    const trip = await this.trips.ensure(organizationId, input.scheduleId, input.serviceDate);
    const affected: { bookingId: string; userId: string; paid: boolean }[] = [];
    let cancelledParcels: { id: string }[] = [];
    await this.database.db.transaction(async (tx) => {
      const [locked] = await tx.select().from(trips).where(eq(trips.id, trip.id)).for('update');
      if (locked!.status === 'cancelled')
        throw conflict('This trip is cancelled', 'TRIP_CANCELLED');
      if (locked!.departedAt) {
        throw conflict('The bus already left', 'TRIP_WRONG_STEP');
      }
      await tx
        .update(trips)
        .set({
          status: 'cancelled',
          cancellationReason: reason,
          cancelledAt: new Date(),
          cancelledByUserId: auth.user.id,
        })
        .where(eq(trips.id, trip.id));
      // A cancelled departure cannot keep cargo in an active transport state. Keep terminal
      // deliveries untouched; every other parcel receives the same cancellation reason.
      cancelledParcels = await tx
        .update(parcels)
        .set({ status: 'cancelled', cancelledAt: new Date(), cancelReason: reason })
        .where(
          and(
            eq(parcels.tripId, trip.id),
            inArray(parcels.status, ['registered', 'in_transit', 'arrived']),
          ),
        )
        .returning({ id: parcels.id });
      const open = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.tripId, trip.id), inArray(bookings.status, ['held', 'confirmed'])))
        .for('update');
      for (const booking of open) {
        const paid = booking.status === 'confirmed';
        if (paid) {
          const [payment] = await tx
            .select()
            .from(payments)
            .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'confirmed')));
          if (payment) {
            await tx
              .update(payments)
              .set({
                status: 'refund_due',
                refundAmount: payment.receivedAmount ?? payment.amount,
              })
              .where(eq(payments.id, payment.id));
          }
          if (booking.tripPackId) {
            // The trips go back to the pack (unless it already expired).
            const [seats] = await tx
              .select({ n: count() })
              .from(bookingPassengers)
              .where(
                and(
                  eq(bookingPassengers.bookingId, booking.id),
                  eq(bookingPassengers.active, true),
                ),
              );
            await this.packs.giveBack(tx, booking.tripPackId, seats?.n ?? 0);
          }
          // Reserved to pay in cash and never collected: no earning, no invoice to correct.
          if (!booking.payOnBoarding || booking.cashCollectedAt) {
            await recordCancellation(tx, booking.id, booking.totalAmount, true);
            await correctFeeInvoice(tx, booking.id);
          }
        } else {
          await tx
            .update(payments)
            .set({ status: 'cancelled' })
            .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
        }
        await tx
          .update(bookings)
          .set({ status: 'cancelled', cancelledAt: new Date(), expiresAt: null })
          .where(eq(bookings.id, booking.id));
        await tx
          .update(bookingPassengers)
          .set({ active: false })
          .where(eq(bookingPassengers.bookingId, booking.id));
        affected.push({ bookingId: booking.id, userId: booking.userId, paid });
      }
    });
    await this.audit.record({
      action: 'trip.cancelled',
      actorUserId: auth.user.id,
      targetType: 'trip',
      targetId: trip.id,
      ip: meta.ip,
      metadata: {
        organizationId,
        reason,
        bookings: affected.length,
        parcels: cancelledParcels.length,
      },
    });
    await Promise.all(
      cancelledParcels.map(({ id }) =>
        this.audit.record({
          action: 'parcel.cancelled',
          actorUserId: auth.user.id,
          targetType: 'parcel',
          targetId: id,
          ip: meta.ip,
          metadata: { organizationId, tripId: trip.id, reason },
        }),
      ),
    );
    // The owners and admins hear of it, so a cancellation they did not make is noticed (ADR-096).
    if (affected.length > 0) {
      const refunds = affected.filter((a) => a.paid).length;
      this.notifications.later(async () => {
        const [route] = await this.database.db
          .select({ name: routes.name })
          .from(routes)
          .where(eq(routes.id, trip.routeId));
        const managers = await this.database.db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.organizationId, organizationId),
              inArray(memberships.role, ['owner', 'admin']),
            ),
          );
        const userIds = managers.map((m) => m.userId).filter((id) => id !== auth.user.id);
        if (!userIds.length) return null;
        return {
          kind: 'departure_cancelled',
          userIds,
          app: 'transport',
          email: true,
          reference: { key: 'tripId', id: trip.id },
          text: (m, locale) =>
            m.departureCancelledStaff(
              route?.name ?? '',
              departureText(trip.departsAt, locale),
              affected.length,
              refunds,
              reason,
            ),
        };
      });
    }
    for (const { bookingId, userId, paid } of affected) {
      this.notifications.later(async () => {
        const booking = await this.notifications.booking(bookingId);
        const [payment] = paid
          ? await this.database.db
              .select()
              .from(payments)
              .where(and(eq(payments.bookingId, bookingId), eq(payments.status, 'refund_due')))
          : [];
        return {
          kind: 'departure_cancelled',
          userIds: [userId],
          app: 'passenger',
          email: true,
          reference: { key: 'bookingId', id: bookingId },
          text: (m, locale) =>
            m.departureCancelled(
              booking.code,
              booking.route,
              departureText(booking.departsAt, locale),
              reason,
              payment
                ? formatPaymentAmount(
                    payment.refundAmount ?? payment.amount,
                    payment.currency,
                    locale,
                  )
                : null,
            ),
        };
      });
    }
    return {
      tripId: trip.id,
      cancelledBookings: affected.length,
      refundsDue: affected.filter((a) => a.paid).length,
    };
  }

  /**
   * The pack can pay for this departure (ADR-028): the user's, active, same kind of vehicle and
   * corridor, the stretch in either direction, an operator that accepts packs, and fewer than
   * `TRIP_PACK_LIMITS.maxFutureBookings` upcoming bookings with it. Trips left and expiry are
   * checked when spending them.
   */
  private async assertPackFits(
    userId: string,
    packId: string,
    context: Awaited<ReturnType<TripsService['resolve']>>,
    week: boolean,
  ): Promise<void> {
    const pack = await this.packs.row(this.database.db, packId);
    if (!pack || pack.userId !== userId) throw notFound('Trip pack not found');
    if (pack.status !== 'active') {
      throw conflict('This trip pack has no trips to use', 'TRIP_PACK_EXHAUSTED');
    }
    const { acceptsTripPacks } = await policyFor(this.database.db, context.operator.id);
    const fits =
      acceptsTripPacks &&
      pack.mode === context.route.mode &&
      context.route.scope === 'suburban' &&
      packCovers([pack.stopAId, pack.stopBId], context.from.id, context.to.id);
    if (!fits) {
      throw conflict('This trip pack does not cover this departure', 'TRIP_PACK_NOT_VALID_HERE');
    }
    const [{ upcoming }] = (await this.database.db
      .select({ upcoming: count() })
      .from(bookings)
      .where(
        and(
          eq(bookings.tripPackId, packId),
          eq(bookings.status, 'confirmed'),
          gt(bookings.departsAt, sql`now()`),
        ),
      )) as [{ upcoming: number }];
    const limit = week
      ? TRIP_PACK_LIMITS.maxFutureBookingsWeek
      : TRIP_PACK_LIMITS.maxFutureBookings;
    if (upcoming >= limit) {
      throw conflict(
        'This trip pack already has the most upcoming bookings it can hold',
        'TRIP_PACK_TOO_MANY_BOOKINGS',
      );
    }
  }

  /** Refund for a confirmed booking now: in the payment's currency, and in the fare's. */
  private async quote(
    db: Database | Transaction,
    booking: BookingRow,
  ): Promise<{
    quote: CancellationQuote;
    payment: PaymentRow | undefined;
    fareRefund: string;
    feeRefund: string;
  }> {
    const [trip] = await db
      .select({
        organizationId: trips.organizationId,
        departedAt: trips.departedAt,
        scope: routes.scope,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(eq(trips.id, booking.tripId));
    // Suburban routes use the suburban tiers: nothing back in the last 30 minutes.
    const refundTiers = refundTiersForScope(await policyFor(db, trip!.organizationId), trip!.scope);
    const [boarded] = await db
      .select({ n: count() })
      .from(bookingPassengers)
      .where(
        and(
          eq(bookingPassengers.bookingId, booking.id),
          sql`${bookingPassengers.boardedAt} is not null`,
        ),
      );
    const [payment] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'confirmed')));
    const hoursLeft = (booking.departsAt.getTime() - Date.now()) / 3_600_000;
    const cancellable = hoursLeft > 0 && (boarded?.n ?? 0) === 0 && !trip!.departedAt;
    if (booking.tripPackId) {
      const pack = await this.packs.row(db, booking.tripPackId);
      const [seats] = await db
        .select({ n: count() })
        .from(bookingPassengers)
        .where(
          and(eq(bookingPassengers.bookingId, booking.id), eq(bookingPassengers.active, true)),
        );
      const inTime = cancellable && hoursLeft * 60 >= TRIP_PACK_RETURN_MINUTES;
      const packUsable =
        pack !== undefined &&
        (pack.status === 'active' || pack.status === 'exhausted') &&
        (pack.expiresAt?.getTime() ?? 0) > Date.now();
      const tripsBack = inTime && packUsable ? (seats?.n ?? 0) : 0;
      return {
        quote: {
          cancellable,
          hoursBeforeDeparture: Math.round(hoursLeft * 10) / 10,
          refundPercent: tripsBack ? 100 : 0,
          refund: null,
          policy: [{ hoursBefore: TRIP_PACK_RETURN_MINUTES / 60, percent: 100 }],
          tripPack: { code: pack?.code ?? '', tripsBack },
        },
        payment: undefined,
        fareRefund: '0.00',
        feeRefund: '0.00',
      };
    }
    // Reserved to pay in cash and not collected yet: nothing was paid, so nothing is refunded.
    const unpaidCash = booking.payOnBoarding && !booking.cashCollectedAt;
    const refundPercent = cancellable && !unpaidCash ? refundPercentFor(refundTiers, hoursLeft) : 0;
    // The refund tiers apply to the whole payment: the fares and, in the same proportion, the
    // service fee (ADR-329; before it, the fee was kept). `faresOf` is the whole total for
    // bookings made before the fee existed.
    const fares = faresOf(booking);
    const refundAmount = payment ? percentOf(payment.amount, refundPercent) : '0.00';
    return {
      quote: {
        cancellable,
        hoursBeforeDeparture: Math.round(hoursLeft * 10) / 10,
        refundPercent,
        refund:
          payment && refundPercent > 0
            ? { amount: refundAmount, currency: payment.currency }
            : null,
        policy: refundTiers,
        tripPack: null,
      },
      payment,
      fareRefund: percentOf(fares, refundPercent),
      feeRefund: percentOf(booking.serviceFee ?? '0.00', refundPercent),
    };
  }

  /**
   * Confirms a held booking once its payment arrived, inside the payment's transaction. Also
   * accepts a hold that ran out but was not released yet: its seats are still this booking's.
   * Row locks serialize this with `expireHolds`. Returns false when the booking is no longer held.
   */
  async confirmHeld(tx: Transaction, bookingId: string): Promise<boolean> {
    const [confirmed] = await tx
      .update(bookings)
      .set({ status: 'confirmed', confirmedAt: new Date(), expiresAt: null })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'held')))
      .returning({ id: bookings.id, userId: bookings.userId });
    // A paid booking by an invited person earns the inviter a waiver (ADR-113).
    if (confirmed?.userId) await this.referrals.onBookingPaid(tx, confirmed.userId, confirmed.id);
    return Boolean(confirmed);
  }

  /** Trips of an organization on a service date, with seat counts. */
  async tripsOn(organizationId: string, serviceDate: string): Promise<TripSummary[]> {
    const rows = await this.database.db
      .select({
        trip: trips,
        route: { id: routes.id, name: routes.name },
        serviceClass: routeSchedules.serviceClass,
        ...assignmentColumns,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .leftJoin(drivers, eq(drivers.id, trips.driverUserId))
      .where(and(eq(trips.organizationId, organizationId), eq(trips.serviceDate, serviceDate)))
      .orderBy(asc(trips.departsAt));
    const counts = await this.seatCounts(rows.map((r) => r.trip.id));
    return rows.map((row) => summary(row, counts));
  }

  /** Occupied seats per trip and booking status, for `summary()`. */
  async seatCounts(tripIds: string[]): Promise<SeatCount[]> {
    if (!tripIds.length) return [];
    return this.database.db
      .select({ tripId: bookingPassengers.tripId, status: bookings.status, seats: count() })
      .from(bookingPassengers)
      .innerJoin(bookings, and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()))
      .where(and(inArray(bookingPassengers.tripId, tripIds), eq(bookingPassengers.active, true)))
      .groupBy(bookingPassengers.tripId, bookings.status);
  }

  async manifest(organizationId: string, tripId: string): Promise<TripManifest> {
    const [row] = await this.database.db
      .select({
        trip: trips,
        route: { id: routes.id, name: routes.name },
        serviceClass: routeSchedules.serviceClass,
        ...assignmentColumns,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .leftJoin(drivers, eq(drivers.id, trips.driverUserId))
      .where(and(eq(trips.id, tripId), eq(trips.organizationId, organizationId)));
    if (!row) throw notFound('Trip not found');
    const passengers = await this.database.db
      .select({ passenger: bookingPassengers, booking: bookings })
      .from(bookingPassengers)
      .innerJoin(bookings, and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()))
      .where(and(eq(bookingPassengers.tripId, tripId), eq(bookingPassengers.active, true)));
    const stops = await this.stops.summaries([
      ...new Set(passengers.flatMap(({ booking }) => [booking.fromStopId, booking.toStopId])),
    ]);
    const counts = Object.entries(
      passengers.reduce<Record<string, number>>((acc, { booking }) => {
        acc[booking.status] = (acc[booking.status] ?? 0) + 1;
        return acc;
      }, {}),
    ).map(([status, seats]) => ({ tripId, status: status as BookingRow['status'], seats }));
    return {
      ...summary(row, counts),
      walkIns: await this.walkIns.ofTrip(organizationId, tripId),
      emptySeatsPaid: passengers.filter(
        ({ passenger, booking }) => passenger.kind === 'empty' && booking.status === 'confirmed',
      ).length,
      passengers: passengers
        .filter(({ passenger }) => passenger.kind === 'person')
        .map(({ passenger, booking }) => ({
          seatNumber: passenger.seatNumber,
          firstName: passenger.firstName,
          lastName: passenger.lastName,
          documentType: passenger.documentType,
          documentNumber: passenger.documentNumber,
          minor: isMinorAge(passengerAge(passenger.birthDate, booking.departsAt)),
          minorAuthorized: booking.minorAuthorization,
          bookingCode: booking.code,
          bookingStatus: booking.status,
          from: stops.get(booking.fromStopId)!,
          to: stops.get(booking.toStopId)!,
          boardedAt: passenger.boardedAt?.toISOString() ?? null,
          pickup: pickupOf(booking),
        }))
        .sort((a, b) => compareSeats(a.seatNumber, b.seatNumber)),
    };
  }

  private async requireMine(userId: string, bookingId: string): Promise<BookingRow> {
    await expireHolds(this.database.db, { userId });
    const [booking] = await this.database.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
    if (!booking) throw notFound();
    return booking;
  }

  async toBookings(rows: BookingRow[]): Promise<Booking[]> {
    if (!rows.length) return [];
    const tripRows = await this.database.db
      .select({
        trip: trips,
        route: { id: routes.id, name: routes.name },
        scope: routes.scope,
        serviceClass: routeSchedules.serviceClass,
        headwayMinutes: routeSchedules.headwayMinutes,
        operator: {
          id: organizations.id,
          type: organizations.type,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
          brandLogoKey: organizations.brandLogoKey,
        },
        ...assignmentColumns,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(routeSchedules, eq(routeSchedules.id, trips.scheduleId))
      .innerJoin(organizations, eq(organizations.id, trips.organizationId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .leftJoin(drivers, eq(drivers.id, trips.driverUserId))
      .where(inArray(trips.id, [...new Set(rows.map((b) => b.tripId))]));
    // Drivers with an approved photo ("Vecino verificado", ADR-053).
    const driverIds = [...new Set(tripRows.flatMap((t) => (t.driver ? [t.driver.userId] : [])))];
    const withPhoto = new Set(
      driverIds.length
        ? (
            await this.database.db
              .select({ userId: driverPhotos.userId })
              .from(driverPhotos)
              .where(
                and(inArray(driverPhotos.userId, driverIds), eq(driverPhotos.status, 'approved')),
              )
          ).map((r) => r.userId)
        : [],
    );
    const ratings = await driverRatings(this.database.db, driverIds);
    const destinationArrivals = await this.database.db
      .select({
        tripId: tripStopArrivals.tripId,
        stopId: tripStopArrivals.stopId,
        arrivedAt: tripStopArrivals.arrivedAt,
      })
      .from(tripStopArrivals)
      .where(inArray(tripStopArrivals.tripId, [...new Set(rows.map((b) => b.tripId))]));
    const destinationArrivalByKey = new Map(
      destinationArrivals.map((arrival) => [
        `${arrival.tripId}:${arrival.stopId}`,
        arrival.arrivedAt,
      ]),
    );
    const passengers = await this.database.db
      .select()
      .from(bookingPassengers)
      .where(
        inArray(
          bookingPassengers.bookingId,
          rows.map((b) => b.id),
        ),
      );
    const paymentRows = await this.database.db
      .select()
      .from(payments)
      .where(
        inArray(
          payments.bookingId,
          rows.map((b) => b.id),
        ),
      );
    const stops = await this.stops.summaries([
      ...new Set(rows.flatMap((b) => [b.fromStopId, b.toStopId])),
    ]);
    const feeInvoices = await this.database.db
      .select({
        bookingId: invoices.bookingId,
        status: invoices.status,
        number: invoices.number,
        controlNumber: invoices.controlNumber,
        issuedOn: invoices.issuedOn,
      })
      .from(invoices)
      .where(
        and(
          inArray(
            invoices.bookingId,
            rows.map((b) => b.id),
          ),
          eq(invoices.reason, 'service_fee'),
        ),
      );
    const packIds = [...new Set(rows.flatMap((b) => (b.tripPackId ? [b.tripPackId] : [])))];
    const packCodes = new Map(
      packIds.length
        ? (
            await this.database.db
              .select({ id: tripPacks.id, code: tripPacks.code })
              .from(tripPacks)
              .where(inArray(tripPacks.id, packIds))
          ).map((p) => [p.id, p.code])
        : [],
    );
    const policies = new Map<string, Awaited<ReturnType<typeof policyFor>>>();
    for (const operatorId of new Set(tripRows.map((t) => t.operator.id))) {
      policies.set(operatorId, await policyFor(this.database.db, operatorId));
    }
    const tripById = new Map(tripRows.map((row) => [row.trip.id, row.trip]));
    const reviewed = await lineReviewStatuses(
      this.database.db,
      'booking',
      rows.map((b) => {
        const arrivedAt =
          destinationArrivalByKey.get(`${b.tripId}:${b.toStopId}`) ??
          tripById.get(b.tripId)?.arrivedAt ??
          null;
        return {
          id: b.id,
          eligible: b.status === 'confirmed' && inReviewWindow(arrivedAt),
        };
      }),
    );
    const connections = await this.connections.connectionsFor(rows);
    return rows.map((booking) => {
      const payment = currentPayment(
        paymentRows.filter((p) => p.bookingId === booking.id),
        booking.status === 'held',
      );
      const trip = tripRows.find((t) => t.trip.id === booking.tripId)!;
      const invoice = feeInvoices.find((i) => i.bookingId === booking.id);
      return {
        id: booking.id,
        code: booking.code,
        status: booking.status,
        trip: {
          id: trip.trip.id,
          scheduleId: trip.trip.scheduleId,
          serviceDate: trip.trip.serviceDate,
          departsAt: toNetworkIso(booking.departsAt),
          arrivesAt: toNetworkIso(booking.arrivesAt),
          departedAt: trip.trip.departedAt?.toISOString() ?? null,
          destinationArrivedAt:
            (
              destinationArrivalByKey.get(`${booking.tripId}:${booking.toStopId}`) ??
              trip.trip.arrivedAt
            )?.toISOString() ?? null,
          serviceClass: trip.serviceClass,
          headwayMinutes: trip.headwayMinutes,
          // Only to whoever paid: who drives and in what ("Vecino verificado", ADR-053).
          driver:
            booking.status === 'confirmed' && trip.driver
              ? {
                  name: [trip.driver.firstName, trip.driver.lastName].filter(Boolean).join(' '),
                  photo: withPhoto.has(trip.driver.userId),
                  rating: ratings.get(trip.driver.userId) ?? noRating(),
                }
              : null,
          vehicle:
            booking.status === 'confirmed' && trip.vehicle
              ? {
                  plate: trip.vehicle.plate,
                  label: trip.vehicle.label,
                  amenities: trip.vehicle.amenities,
                }
              : null,
          cancellation:
            trip.trip.status === 'cancelled'
              ? { reason: trip.trip.cancellationReason ?? '' }
              : null,
          delay: delayOf(trip.trip),
        },
        operator: {
          id: trip.operator.id,
          type: trip.operator.type,
          legalName: trip.operator.legalName,
          tradeName: trip.operator.tradeName,
          brandLogoUrl: trip.operator.brandLogoKey
            ? `/api/v1/organizations/${trip.operator.id}/brand-logo/file`
            : null,
        },
        route: trip.route,
        from: stops.get(booking.fromStopId)!,
        to: stops.get(booking.toStopId)!,
        passengers: passengers
          .filter((p) => p.bookingId === booking.id && p.kind === 'person')
          .sort((a, b) => compareSeats(a.seatNumber, b.seatNumber))
          .map((p: BookingPassengerRow) => ({
            seatNumber: p.seatNumber,
            firstName: p.firstName,
            lastName: p.lastName,
            documentType: p.documentType,
            documentNumber: p.documentNumber,
            minor: isMinorAge(passengerAge(p.birthDate, booking.departsAt)),
            fare: booking.fareAmount,
            ticket:
              booking.status === 'confirmed' && p.active
                ? {
                    qr: `${TICKET_QR_PREFIX}${p.id}`,
                    pin: p.pin,
                    boardedAt: p.boardedAt?.toISOString() ?? null,
                  }
                : null,
          })),
        emptySeats: booking.emptySeats,
        total: { amount: booking.totalAmount, currency: booking.currency },
        fares: faresOf(booking),
        serviceFee:
          booking.serviceFee !== null && booking.serviceFeeRate !== null
            ? { amount: booking.serviceFee, rate: booking.serviceFeeRate }
            : null,
        expiresAt:
          booking.status === 'held' && booking.expiresAt ? booking.expiresAt.toISOString() : null,
        payment: payment ? toPayment(payment) : null,
        payOnBoarding: booking.payOnBoarding
          ? { collected: booking.cashCollectedAt !== null }
          : null,
        tripPack: booking.tripPackId
          ? { id: booking.tripPackId, code: packCodes.get(booking.tripPackId) ?? '' }
          : null,
        pickup:
          booking.pickupSurcharge && pickupOf(booking)
            ? { ...pickupOf(booking)!, surcharge: booking.pickupSurcharge }
            : null,
        refundPolicy: policies.has(trip.operator.id)
          ? refundTiersForScope(policies.get(trip.operator.id)!, trip.scope)
          : [],
        billing: billingOf(booking),
        contactPhone: booking.contactPhone,
        invoice: invoice
          ? {
              status: invoice.status,
              number: invoice.number,
              controlNumber: invoice.controlNumber,
              issuedOn: invoice.issuedOn,
            }
          : null,
        review: reviewed.get(booking.id)!,
        connection: connections.get(booking.id) ?? null,
        createdAt: booking.createdAt.toISOString(),
      };
    });
  }
}

/** `vtp-7k3qxa`, `VTP7K3QXA` or `7K3QXA` → `VTP-7K3QXA`; null if it cannot be a booking code. */
export function normalizeBookingCode(input: string): string | null {
  const bare = input
    .trim()
    .toUpperCase()
    .replace(/^VTP-?/, '');
  return /^[A-Z0-9]{6}$/.test(bare) ? `VTP-${bare}` : null;
}

function billingOf(booking: BookingRow): InvoiceBuyer | null {
  const idType = BUYER_ID_TYPES.find((t) => t === booking.billingIdType);
  if (!booking.billingName || !idType || !booking.billingIdNumber) return null;
  return {
    name: booking.billingName,
    idType,
    idNumber: booking.billingIdNumber,
    address: booking.billingAddress,
  };
}

export type SeatCount = { tripId: string; status: BookingRow['status']; seats: number };

export function summary(
  row: {
    trip: TripRow;
    route: { id: string; name: string };
    serviceClass: TripSummary['serviceClass'];
    vehicle: TripSummary['vehicle'];
    driver: TripSummary['driver'];
  },
  counts: SeatCount[],
): TripSummary {
  const { trip } = row;
  const seatsWith = (status: BookingRow['status']) =>
    counts
      .filter((c) => c.tripId === trip.id && c.status === status)
      .reduce((n, c) => n + c.seats, 0);
  return {
    id: trip.id,
    scheduleId: trip.scheduleId,
    serviceDate: trip.serviceDate,
    route: row.route,
    departureTime: toNetworkIso(trip.departsAt).slice(11, 16),
    serviceClass: row.serviceClass,
    capacity: trip.capacity,
    soldSeats: seatsWith('confirmed'),
    heldSeats: seatsWith('held'),
    vehicle: row.vehicle,
    driver: row.driver,
    departedAt: trip.departedAt?.toISOString() ?? null,
    arrivedAt: trip.arrivedAt?.toISOString() ?? null,
    cancellation:
      trip.status === 'cancelled' && trip.cancelledAt
        ? { reason: trip.cancellationReason ?? '', at: trip.cancelledAt.toISOString() }
        : null,
    delay: delayOf(trip),
  };
}

/** The announced delay of a trip (ADR-142), or null when it is on time. */
export function delayOf(trip: {
  delayMinutes: number | null;
  delayReason: string | null;
  delayedAt: Date | null;
}): TripDelay | null {
  return trip.delayMinutes && trip.delayedAt
    ? { minutes: trip.delayMinutes, reason: trip.delayReason, at: trip.delayedAt.toISOString() }
    : null;
}
