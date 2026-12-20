import {
  and,
  countDistinct,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { bookingPassengers, bookings, seatPicks, trips } from './bookings.schema.js';

/** A seat counts as taken while its booking is confirmed or its hold has not run out. */
export const occupiesSeat = (): SQL =>
  or(
    eq(bookings.status, 'confirmed'),
    and(eq(bookings.status, 'held'), gt(bookings.expiresAt, sql`now()`)),
  )!;

/** Passengers whose seat is taken for any part of the stretch [from, to) of the route. */
export const overlapsSegment = (fromSequence: number, toSequence: number): SQL =>
  and(
    lt(bookingPassengers.fromSequence, toSequence),
    gt(bookingPassengers.toSequence, fromSequence),
  )!;

/** An open ticket or any seat sold for the whole trip covers every stop. */
export const WHOLE_TRIP = { fromSequence: 0, toSequence: 1_000_000 } as const;

/**
 * Taken seats per `scheduleId:serviceDate`, for the schedules given. With `dates`, only trips of
 * those service dates (inclusive) are read: without it every past trip of the schedule is scanned.
 */
export async function takenSeatCounts(
  db: Database,
  scheduleIds: string[],
  dates?: { from: string; to: string },
  /**
   * The stretch each schedule is asked for (ADR-184): only passengers whose seat is taken for
   * some part of it count, as in the detailed availability. Without it, the whole trip counts.
   */
  segments?: Map<string, { fromSequence: number; toSequence: number }>,
): Promise<Map<string, number>> {
  if (!scheduleIds.length) return new Map();
  const ids = [...new Set(scheduleIds)];
  const overlap = (id: string) => {
    const segment = segments?.get(id);
    return segment
      ? and(eq(trips.scheduleId, id), overlapsSegment(segment.fromSequence, segment.toSequence))!
      : eq(trips.scheduleId, id);
  };
  const rows = await db
    .select({
      scheduleId: trips.scheduleId,
      serviceDate: trips.serviceDate,
      // Two passengers who share a seat on different stretches take it once.
      taken: countDistinct(bookingPassengers.seatNumber),
    })
    .from(trips)
    .innerJoin(
      bookingPassengers,
      and(eq(bookingPassengers.tripId, trips.id), eq(bookingPassengers.active, true)),
    )
    .innerJoin(bookings, and(eq(bookings.id, bookingPassengers.bookingId), occupiesSeat()))
    .where(
      and(
        or(...ids.map(overlap)),
        dates ? gte(trips.serviceDate, dates.from) : undefined,
        dates ? lte(trips.serviceDate, dates.to) : undefined,
      ),
    )
    .groupBy(trips.scheduleId, trips.serviceDate);
  return new Map(rows.map((r) => [`${r.scheduleId}:${r.serviceDate}`, r.taken]));
}

/**
 * Releases the seats of holds that ran out: of one trip before taking seats, or of one user before
 * showing or paying their bookings (a request never touches other users' bookings). Seat counts
 * already ignore holds past their time (`occupiesSeat`), so nothing waits for this to run.
 */
export async function expireHolds(
  db: Database | Transaction,
  scope: { tripId?: string; userId?: string } = {},
): Promise<number> {
  const expired = await db
    .update(bookings)
    .set({ status: 'expired' })
    .where(
      and(
        eq(bookings.status, 'held'),
        sql`${bookings.expiresAt} <= now()`,
        scope.tripId ? eq(bookings.tripId, scope.tripId) : undefined,
        scope.userId ? eq(bookings.userId, scope.userId) : undefined,
      ),
    )
    .returning({ id: bookings.id });
  if (expired.length) {
    await db
      .update(bookingPassengers)
      .set({ active: false })
      .where(
        inArray(
          bookingPassengers.bookingId,
          expired.map((b) => b.id),
        ),
      );
  }
  return expired.length;
}

/** Seats of the trip picked by someone other than `holder` and not yet expired. */
export async function picksOfOthers(
  db: Pick<Transaction, 'select'>,
  tripId: string,
  holder: string | null,
): Promise<string[]> {
  const rows = await db
    .select({ seatNumber: seatPicks.seatNumber })
    .from(seatPicks)
    .where(
      and(
        eq(seatPicks.tripId, tripId),
        gt(seatPicks.expiresAt, sql`now()`),
        holder ? ne(seatPicks.holder, holder) : undefined,
      ),
    );
  return rows.map((r) => r.seatNumber);
}
