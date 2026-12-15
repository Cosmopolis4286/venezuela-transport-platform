import {
  RELIABILITY_WINDOW_DAYS,
  computeReliability,
  todayInVenezuela,
  type Reliability,
} from '@vtp/shared-types';
import { and, count, gte, lt, sql } from 'drizzle-orm';
import type { DatabaseService } from '../../database/database.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { addDays } from '../network/departures.js';

/**
 * Reliability per company and per route (ADR-129). Counts past departures of the last
 * `RELIABILITY_WINDOW_DAYS` days that had paying passengers (or were cancelled with bookings):
 * a departure ran when its driver marked it or a ticket was scanned.
 */
type Stats = { byOrganization: Map<string, Reliability>; byRoute: Map<string, Reliability> };

const CACHE_MS = 60_000;
let cached: { at: number; stats: Stats } | null = null;

/**
 * Same numbers as `computeReliabilityStats`, kept one minute in memory: the public catalog and
 * every search ask for them and they only change when a day closes. Tests always recompute.
 */
export async function reliabilityStats(database: DatabaseService): Promise<Stats> {
  if (process.env.NODE_ENV === 'test') return computeReliabilityStats(database);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.stats;
  const stats = await computeReliabilityStats(database);
  cached = { at: Date.now(), stats };
  return stats;
}

export async function computeReliabilityStats(
  database: DatabaseService,
  now = new Date(),
): Promise<Stats> {
  const today = todayInVenezuela(now);
  const from = addDays(today, -RELIABILITY_WINDOW_DAYS);
  const hasConfirmed = sql`exists (select 1 from bookings b where b.trip_id = ${trips.id} and b.status = 'confirmed')`;
  const hasAnyBooking = sql`exists (select 1 from bookings b where b.trip_id = ${trips.id} and b.status in ('confirmed', 'cancelled'))`;
  const ran = sql`(${trips.departedAt} is not null or exists (select 1 from booking_passengers p where p.trip_id = ${trips.id} and p.boarded_at is not null))`;
  const rows = await database.db
    .select({
      organizationId: trips.organizationId,
      routeId: trips.routeId,
      trips: count(),
      completed: sql<number>`count(*) filter (where ${trips.status} = 'scheduled' and ${ran})::int`,
      cancelled: sql<number>`count(*) filter (where ${trips.status} = 'cancelled')::int`,
    })
    .from(trips)
    .where(
      and(
        gte(trips.serviceDate, from),
        lt(trips.serviceDate, today),
        sql`((${trips.status} = 'cancelled' and ${hasAnyBooking}) or ${hasConfirmed})`,
      ),
    )
    .groupBy(trips.organizationId, trips.routeId);
  const sum = new Map<string, { trips: number; completed: number; cancelled: number }>();
  const byRoute = new Map<string, Reliability>();
  for (const row of rows) {
    byRoute.set(row.routeId, computeReliability(row));
    const total = sum.get(row.organizationId) ?? { trips: 0, completed: 0, cancelled: 0 };
    total.trips += row.trips;
    total.completed += row.completed;
    total.cancelled += row.cancelled;
    sum.set(row.organizationId, total);
  }
  return {
    byOrganization: new Map([...sum].map(([id, counts]) => [id, computeReliability(counts)])),
    byRoute,
  };
}

/** What a line with no history shows. */
export const NO_HISTORY: Reliability = computeReliability({ trips: 0, completed: 0, cancelled: 0 });
