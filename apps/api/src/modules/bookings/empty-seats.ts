import { and, eq, gt, sql } from 'drizzle-orm';
import {
  EMPTY_SEATS_MAX_CAPACITY,
  EMPTY_SEATS_MAX_PERCENT,
  EMPTY_SEATS_MIN_PERCENT,
} from '@vtp/shared-types';
import type { Database, Transaction } from '../../database/database.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { bookingPassengers, bookings } from './bookings.schema.js';

/** What each empty seat costs, in cents: the fare's percentage, rounded to the cent (ADR-219). */
export function emptySeatCents(fareCents: number, percent: number): number {
  return Math.round((fareCents * percent) / 100);
}

/** Is `percent` a price an operator or an admin may set? */
export function isEmptySeatsPercent(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= EMPTY_SEATS_MIN_PERCENT &&
    value <= EMPTY_SEATS_MAX_PERCENT
  );
}

/**
 * Seats of the vehicle nobody holds, picked or is taking in the stretch: the ones a passenger may
 * pay for (ADR-219), in the order of `valid` (the seat map). A vehicle of more than 8 seats offers none: it is not "the car".
 */
export function emptySeatsOf(valid: Iterable<string>, unavailable: Iterable<string>): string[] {
  const all = [...valid];
  if (all.length > EMPTY_SEATS_MAX_CAPACITY) return [];
  const busy = new Set(unavailable);
  return all.filter((seat) => !busy.has(seat));
}

/** The platform's default price of an empty seat (ADR-219), as a percentage of the fare. */
export async function defaultEmptySeatsPercent(db: Database | Transaction): Promise<number> {
  const [row] = await db
    .select({ percent: platformSettings.emptySeatsPercent })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1));
  return row?.percent ?? EMPTY_SEATS_MAX_PERCENT;
}

/** The person already holds an unpaid "empty seats" booking (one at a time, ADR-219). */
export async function hasOpenEmptySeatsHold(
  db: Database | Transaction,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(bookingPassengers, eq(bookingPassengers.bookingId, bookings.id))
    .where(
      and(
        eq(bookings.userId, userId),
        eq(bookings.status, 'held'),
        gt(bookings.expiresAt, sql`now()`),
        eq(bookingPassengers.kind, 'empty'),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * What a passenger would pay to take every free seat of the stretch (ADR-219), or null when the
 * departure does not offer it, it is not a car, no seat is free or the platform's line does not
 * operate it. Prices come from the schedule's percentage or the platform's default.
 */
export async function emptySeatsOfferFor(
  db: Database | Transaction,
  input: {
    schedule: { allowEmptySeats: boolean; emptySeatsPercent: number | null };
    operatorId: string;
    fare: string | null;
    validSeats: Iterable<string>;
    unavailable: Iterable<string>;
  },
): Promise<{ seats: number; each: string; fares: string; percent: number } | null> {
  if (!input.schedule.allowEmptySeats || input.fare === null) return null;
  const [operator] = await db
    .select({ platform: organizations.operatedByPlatform })
    .from(organizations)
    .where(eq(organizations.id, input.operatorId));
  if (!operator?.platform) return null;
  const free = emptySeatsOf(input.validSeats, input.unavailable);
  if (!free.length) return null;
  const percent = input.schedule.emptySeatsPercent ?? (await defaultEmptySeatsPercent(db));
  const each = emptySeatCents(Math.round(Number(input.fare) * 100), percent);
  return {
    seats: free.length,
    each: (each / 100).toFixed(2),
    fares: ((each * free.length) / 100).toFixed(2),
    percent,
  };
}
