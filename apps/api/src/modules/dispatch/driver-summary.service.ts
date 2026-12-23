import { Injectable } from '@nestjs/common';
import { NETWORK_TIME_ZONE, type DriverSummary } from '@vtp/shared-types';
import { and, eq, gte, isNotNull, lt, ne, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { bookingPassengers, bookings, trips } from '../bookings/bookings.schema.js';
import { addDays, todayInVenezuela } from '../network/departures.js';
import { taxiRides } from '../taxi/taxi.schema.js';

const DAY_MS = 86_400_000;

/** What a driver did in the last 7 or 30 days: finished trips, passengers and completed rides. */
@Injectable()
export class DriverSummaryService {
  constructor(private readonly database: DatabaseService) {}

  async summary(userId: string, days: number): Promise<DriverSummary> {
    const to = todayInVenezuela();
    const from = addDays(to, -(days - 1));
    // Venezuelan midnight bounds, as the reports do: the zone is a constant inside the SQL.
    const zone = sql.raw(`'${NETWORK_TIME_ZONE}'`);
    const start = new Date(Date.parse(`${from}T00:00:00-04:00`));
    const end = new Date(Date.parse(`${to}T00:00:00-04:00`) + DAY_MS);
    const db = this.database.db;

    const tripDay = sql<string>`to_char(${trips.arrivedAt} at time zone ${zone}, 'YYYY-MM-DD')`;
    const tripRows = await db
      .select({
        date: tripDay,
        trips: sql<number>`count(distinct ${trips.id})::int`,
        passengers: sql<number>`count(${bookings.id})::int`,
      })
      .from(trips)
      .leftJoin(
        bookingPassengers,
        and(
          eq(bookingPassengers.tripId, trips.id),
          eq(bookingPassengers.active, true),
          eq(bookingPassengers.kind, 'person'),
        ),
      )
      .leftJoin(
        bookings,
        and(eq(bookings.id, bookingPassengers.bookingId), eq(bookings.status, 'confirmed')),
      )
      .where(
        and(
          eq(trips.driverUserId, userId),
          ne(trips.status, 'cancelled'),
          isNotNull(trips.arrivedAt),
          gte(trips.arrivedAt, start),
          lt(trips.arrivedAt, end),
        ),
      )
      .groupBy(tripDay);

    const rideDay = sql<string>`to_char(${taxiRides.completedAt} at time zone ${zone}, 'YYYY-MM-DD')`;
    const rideRows = await db
      .select({
        date: rideDay,
        currency: taxiRides.fareCurrency,
        rides: sql<number>`count(*)::int`,
        amount: sql<string>`coalesce(sum(${taxiRides.fareAmount}), 0)::numeric(14, 2)::text`,
      })
      .from(taxiRides)
      .where(
        and(
          eq(taxiRides.driverUserId, userId),
          eq(taxiRides.status, 'completed'),
          gte(taxiRides.completedAt, start),
          lt(taxiRides.completedAt, end),
        ),
      )
      .groupBy(rideDay, taxiRides.fareCurrency);

    const perDay = [];
    for (let i = 0; i < days; i += 1) {
      const date = addDays(from, i);
      const t = tripRows.find((r) => r.date === date);
      perDay.push({
        date,
        trips: t?.trips ?? 0,
        // Only seats of confirmed (paid) bookings count: the others did not match the join.
        passengers: t?.passengers ?? 0,
        rides: rideRows.filter((r) => r.date === date).reduce((n, r) => n + r.rides, 0),
      });
    }
    const fares = new Map<string, number>();
    for (const r of rideRows) {
      if (r.currency) fares.set(r.currency, (fares.get(r.currency) ?? 0) + Number(r.amount));
    }
    return {
      from,
      to,
      days: perDay,
      totals: {
        trips: perDay.reduce((n, d) => n + d.trips, 0),
        passengers: perDay.reduce((n, d) => n + d.passengers, 0),
        rides: perDay.reduce((n, d) => n + d.rides, 0),
        ridesFares: [...fares.entries()].map(([currency, amount]) => ({
          currency,
          amount: amount.toFixed(2),
        })),
      },
    };
  }
}
