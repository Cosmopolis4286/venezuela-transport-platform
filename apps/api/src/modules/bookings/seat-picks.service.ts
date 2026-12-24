import { HttpStatus, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, lte, sql } from 'drizzle-orm';
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_PICK_MINUTES,
  type SeatPickRequest,
  type SeatPickResult,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import { bookingPassengers, bookings, seatPicks, trips } from './bookings.schema.js';
import { occupiesSeat, overlapsSegment } from './occupancy.js';
import { isBookable, seatNumbersOf, TripsService } from './trips.service.js';

/** Picks one address can hold on a trip: stops a script from blocking the whole bus. */
const MAX_PICKS_PER_IP_AND_TRIP = 24;

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

const SEAT_TAKEN = 'One of the seats was just taken, choose another';

/**
 * Reserves seats for a few minutes while the passenger fills in the form (ADR-175). Before this,
 * the seat was only held after typing every passenger's data, and it could be gone by then.
 */
@Injectable()
export class SeatPicksService {
  constructor(
    private readonly database: DatabaseService,
    private readonly trips: TripsService,
  ) {}

  async pick(input: SeatPickRequest, meta: RequestMeta): Promise<SeatPickResult> {
    const wanted = input.seats.map((s) => s.trim().toUpperCase());
    if (new Set(wanted).size !== wanted.length) {
      throw invalid('Choose each seat only once');
    }
    if (wanted.length > MAX_SEATS_PER_BOOKING) {
      throw invalid(`Pick up to ${MAX_SEATS_PER_BOOKING} seats`);
    }
    const context = await this.trips.resolve(
      input.scheduleId,
      input.serviceDate,
      input.fromStopId,
      input.toStopId,
    );
    if (context.schedule.headwayMinutes !== null) {
      throw invalid('This service sells open tickets: there are no seats to pick');
    }
    if (!context.fare || context.route.serviceNotice || !isBookable(context)) {
      throw ApiException.conflict(
        'This trip cannot be booked online yet',
        'DEPARTURE_NOT_BOOKABLE',
      );
    }
    try {
      return await this.database.db.transaction(async (tx) => {
        const created = await this.trips.getOrCreate(tx, context);
        // Same lock, same order as a booking (trip first, then its seats): two people choosing
        // the same seats in opposite order could otherwise deadlock and fail with a 500.
        const [trip] = await tx.select().from(trips).where(eq(trips.id, created.id)).for('update');
        if (!trip)
          throw ApiException.conflict('This departure was cancelled', 'DEPARTURE_NOT_BOOKABLE');
        if (trip.status !== 'scheduled') {
          throw ApiException.conflict('This departure was cancelled', 'DEPARTURE_NOT_BOOKABLE');
        }
        const valid = seatNumbersOf(trip);
        const unknown = wanted.find((seat) => !valid.has(seat));
        if (unknown) throw invalid(`Seat ${unknown} does not exist on this vehicle`);

        await tx
          .delete(seatPicks)
          .where(and(eq(seatPicks.tripId, trip.id), lte(seatPicks.expiresAt, sql`now()`)));
        const mine = await tx
          .select()
          .from(seatPicks)
          .where(and(eq(seatPicks.tripId, trip.id), eq(seatPicks.holder, input.holder)));
        const keep = new Map(
          mine.filter((p) => wanted.includes(p.seatNumber)).map((p) => [p.seatNumber, p]),
        );
        const drop = mine.filter((p) => !keep.has(p.seatNumber)).map((p) => p.seatNumber);
        if (drop.length) {
          await tx
            .delete(seatPicks)
            .where(
              and(
                eq(seatPicks.tripId, trip.id),
                eq(seatPicks.holder, input.holder),
                inArray(seatPicks.seatNumber, drop),
              ),
            );
        }
        const fresh = wanted.filter((seat) => !keep.has(seat));
        if (fresh.length) {
          const sold = await tx
            .select({ seatNumber: bookingPassengers.seatNumber })
            .from(bookingPassengers)
            .innerJoin(bookings, and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()))
            .where(
              and(
                eq(bookingPassengers.tripId, trip.id),
                eq(bookingPassengers.active, true),
                inArray(bookingPassengers.seatNumber, fresh),
                overlapsSegment(context.fromSequence, context.toSequence),
              ),
            );
          if (sold.length) throw ApiException.conflict(SEAT_TAKEN, 'SEAT_TAKEN');
          if (meta.ip) {
            const [row] = await tx
              .select({ held: count() })
              .from(seatPicks)
              .where(and(eq(seatPicks.tripId, trip.id), eq(seatPicks.ip, meta.ip)));
            if ((row?.held ?? 0) + fresh.length > MAX_PICKS_PER_IP_AND_TRIP) {
              throw ApiException.conflict(
                'Pay or cancel your pending bookings before holding more seats',
                'TOO_MANY_HOLDS',
              );
            }
          }
          // The primary key (trip, seat) rejects a seat another holder picked first.
          await tx.insert(seatPicks).values(
            fresh.map((seatNumber) => ({
              tripId: trip.id,
              seatNumber,
              holder: input.holder,
              ip: meta.ip ?? null,
              expiresAt:
                sql`now() + make_interval(mins => ${SEAT_PICK_MINUTES})` as unknown as Date,
            })),
          );
        }
        if (!wanted.length) return { seats: [], expiresAt: null };
        const [last] = await tx
          .select({ expiresAt: sql<Date>`min(${seatPicks.expiresAt})` })
          .from(seatPicks)
          .where(and(eq(seatPicks.tripId, trip.id), eq(seatPicks.holder, input.holder)));
        return { seats: wanted, expiresAt: new Date(last!.expiresAt).toISOString() };
      });
    } catch (error) {
      if ((error as { code?: string; cause?: { code?: string } }).cause?.code === '23505') {
        throw ApiException.conflict(SEAT_TAKEN, 'SEAT_TAKEN');
      }
      throw error;
    }
  }
}
