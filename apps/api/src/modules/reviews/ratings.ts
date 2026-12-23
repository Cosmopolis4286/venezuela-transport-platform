import {
  PASSENGER_RATING_WINDOW,
  RATING_PUBLIC_MIN_COUNT,
  REVIEW_WINDOW_DAYS,
  type LineReviewStatus,
  type Rating,
  type ReceivedReview,
} from '@vtp/shared-types';
import { and, desc, eq, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { Database } from '../../database/database.service.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { lineReviews } from './reviews.schema.js';

/** Stars shown to other people: null until enough ratings, so one angry vote is not a verdict. */
export function toRating(sum: number, count: number, decimals: number): Rating {
  if (count < RATING_PUBLIC_MIN_COUNT) return { average: null, count };
  const factor = 10 ** decimals;
  return { average: Math.round((sum / count) * factor) / factor, count };
}

/** Each line's stars from its passengers; reviews hidden by staff do not count. */
export async function lineRatings(
  db: Database,
  organizationIds: string[],
): Promise<Map<string, Rating>> {
  const ids = [...new Set(organizationIds)];
  const result = new Map<string, Rating>();
  if (!ids.length) return result;
  const rows = await db
    .select({
      organizationId: lineReviews.organizationId,
      sum: sql<string>`sum(${lineReviews.rating})`,
      count: sql<number>`count(*)::int`,
    })
    .from(lineReviews)
    .where(and(inArray(lineReviews.organizationId, ids), isNull(lineReviews.hiddenAt)))
    .groupBy(lineReviews.organizationId);
  for (const row of rows) result.set(row.organizationId, toRating(Number(row.sum), row.count, 1));
  return result;
}

export const noRating = (): Rating => ({ average: null, count: 0 });

/**
 * The average of a person's latest ratings: drivers by their passengers (`rating`), passengers
 * by their drivers (`passengerRating`). Only the last `PASSENGER_RATING_WINDOW`, so people can
 * recover from a bad stretch.
 */
async function recentRatings(
  db: Database,
  role: 'driver' | 'passenger',
  userIds: string[],
): Promise<Map<string, Rating>> {
  const ids = [...new Set(userIds)];
  const result = new Map<string, Rating>();
  if (!ids.length) return result;
  const person = role === 'driver' ? taxiRides.driverUserId : taxiRides.passengerUserId;
  const stars = role === 'driver' ? taxiRides.rating : taxiRides.passengerRating;
  const at = role === 'driver' ? taxiRides.ratedAt : taxiRides.passengerRatedAt;
  const ranked = db
    .select({
      userId: sql<string>`${person}`.as('user_id'),
      stars: sql<number>`${stars}`.as('stars'),
      position: sql<number>`row_number() over (partition by ${person} order by ${at} desc)`.as(
        'position',
      ),
    })
    .from(taxiRides)
    .where(and(inArray(person, ids), isNotNull(stars)))
    .as('ranked');
  const rows = await db
    .select({
      userId: ranked.userId,
      sum: sql<string>`sum(${ranked.stars})`,
      count: sql<number>`count(*)::int`,
    })
    .from(ranked)
    .where(lte(ranked.position, PASSENGER_RATING_WINDOW))
    .groupBy(ranked.userId);
  for (const row of rows) result.set(row.userId, toRating(Number(row.sum), row.count, 2));
  return result;
}

export const driverRatings = (db: Database, userIds: string[]) =>
  recentRatings(db, 'driver', userIds);
export const passengerRatings = (db: Database, userIds: string[]) =>
  recentRatings(db, 'passenger', userIds);

/** The comments a driver received, newest first, without who wrote them. */
export async function receivedByDriver(
  db: Database,
  userId: string,
  limit = 50,
): Promise<ReceivedReview[]> {
  const rows = await db
    .select({
      rating: taxiRides.rating,
      comment: taxiRides.ratingComment,
      at: taxiRides.ratedAt,
    })
    .from(taxiRides)
    .where(and(eq(taxiRides.driverUserId, userId), isNotNull(taxiRides.rating)))
    .orderBy(desc(taxiRides.ratedAt))
    .limit(limit);
  return rows.map((r) => ({
    rating: r.rating!,
    comment: r.comment,
    createdAt: r.at!.toISOString(),
  }));
}

const WINDOW_MS = REVIEW_WINDOW_DAYS * 86_400_000;

/** True while a finished ride or trip can still be reviewed. */
export const inReviewWindow = (finishedAt: Date | null, now = new Date()): boolean =>
  finishedAt !== null &&
  finishedAt.getTime() <= now.getTime() &&
  now.getTime() - finishedAt.getTime() <= WINDOW_MS;

type Source = 'taxi' | 'booking';

/** Where each ride or booking stands on reviewing its line, in one query. */
export async function lineReviewStatuses(
  db: Database,
  source: Source,
  items: { id: string; eligible: boolean }[],
): Promise<Map<string, LineReviewStatus>> {
  const result = new Map<string, LineReviewStatus>();
  if (!items.length) return result;
  const column = source === 'taxi' ? lineReviews.taxiRideId : lineReviews.bookingId;
  const rows = await db
    .select({ id: column, rating: lineReviews.rating })
    .from(lineReviews)
    .where(
      inArray(
        column,
        items.map((i) => i.id),
      ),
    );
  const given = new Map(rows.map((r) => [r.id!, r.rating]));
  for (const item of items) {
    const rating = given.get(item.id) ?? null;
    result.set(item.id, { canReview: item.eligible && rating === null, rating });
  }
  return result;
}
