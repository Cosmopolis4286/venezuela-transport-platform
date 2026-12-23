import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CONNECTION_MARGIN_MINUTES,
  JOURNEY_MAX_WAIT_MINUTES,
  toNetworkIso,
  type BookingConnection,
  type ConnectionAlternatives,
} from '@vtp/shared-types';
import { and, asc, eq, gt, gte, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
import { addDays } from '../network/departures.js';
import { routes } from '../network/network.schema.js';
import { SearchService } from '../network/search.service.js';
import { departureText } from '../notifications/format.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { bookings, trips, type BookingRow } from './bookings.schema.js';
import { connectionAtRisk, expectedArrival, pickPrevious } from './connections.js';

const MAX_ALTERNATIVES = 5;
const WAIT_MS = JOURNEY_MAX_WAIT_MINUTES * 60_000;

/** Held (and not expired) or paid: the bookings a passenger still counts on. */
const alive = () =>
  or(
    eq(bookings.status, 'confirmed'),
    and(eq(bookings.status, 'held'), gt(bookings.expiresAt, new Date())),
  );

/**
 * Journeys with a change, protected without money (ADR-201). Each leg is still bought on its
 * own, but when the same person has two bookings where the first arrives at the stop the second
 * leaves from, soon enough, they are linked. If the company then announces the first one leaves
 * late and the change gets tight, the passenger is warned (once per delay) and can see other
 * departures to finish the journey. Nothing is charged or refunded.
 */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly search: SearchService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Links a booking just made to the leg before it, or, when it is the earlier leg, to the one
   * after it (bought first). Runs inside the booking's transaction; returns the id of the leg
   * before, when there is one.
   */
  async link(
    tx: Transaction,
    booking: Pick<
      BookingRow,
      'id' | 'userId' | 'tripId' | 'fromStopId' | 'toStopId' | 'departsAt' | 'arrivesAt'
    >,
  ): Promise<string | null> {
    const before = await tx
      .select({ id: bookings.id, arrivesAt: bookings.arrivesAt })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, booking.userId),
          eq(bookings.toStopId, booking.fromStopId),
          ne(bookings.tripId, booking.tripId),
          ne(bookings.id, booking.id),
          gte(bookings.arrivesAt, new Date(booking.departsAt.getTime() - WAIT_MS)),
          lte(bookings.arrivesAt, booking.departsAt),
          alive(),
        ),
      );
    const previous = pickPrevious(before, booking.departsAt);
    if (previous) {
      await tx
        .update(bookings)
        .set({ connectsFromBookingId: previous.id })
        .where(eq(bookings.id, booking.id));
      return previous.id;
    }
    const [next] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, booking.userId),
          eq(bookings.fromStopId, booking.toStopId),
          ne(bookings.tripId, booking.tripId),
          ne(bookings.id, booking.id),
          isNull(bookings.connectsFromBookingId),
          gte(bookings.departsAt, booking.arrivesAt),
          lte(bookings.departsAt, new Date(booking.arrivesAt.getTime() + WAIT_MS)),
          alive(),
        ),
      )
      .orderBy(asc(bookings.departsAt))
      .limit(1);
    if (next) {
      await tx
        .update(bookings)
        .set({ connectsFromBookingId: booking.id })
        .where(eq(bookings.id, next.id));
    }
    return null;
  }

  /** The connection of each booking that has a live earlier leg, for `Booking.connection`. */
  async connectionsFor(rows: readonly BookingRow[]): Promise<Map<string, BookingConnection>> {
    const linked = rows.filter((b) => b.connectsFromBookingId);
    const result = new Map<string, BookingConnection>();
    if (!linked.length) return result;
    const firstIds = [...new Set(linked.map((b) => b.connectsFromBookingId!))];
    const firsts = await this.database.db
      .select({
        id: bookings.id,
        code: bookings.code,
        status: bookings.status,
        expiresAt: bookings.expiresAt,
        arrivesAt: bookings.arrivesAt,
        delay: trips.delayMinutes,
        routeName: routes.name,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(inArray(bookings.id, firstIds));
    const nextDelays = await this.database.db
      .select({ id: trips.id, delay: trips.delayMinutes })
      .from(trips)
      .where(inArray(trips.id, [...new Set(linked.map((b) => b.tripId))]));
    const now = Date.now();
    for (const booking of linked) {
      const first = firsts.find((f) => f.id === booking.connectsFromBookingId);
      if (!first) continue;
      const counts =
        first.status === 'confirmed' ||
        (first.status === 'held' && first.expiresAt !== null && first.expiresAt.getTime() > now);
      if (!counts) continue;
      const nextDelay = nextDelays.find((t) => t.id === booking.tripId)?.delay ?? null;
      result.set(booking.id, {
        fromBooking: { id: first.id, code: first.code, routeName: first.routeName },
        expectedArrival: toNetworkIso(expectedArrival(first.arrivesAt, first.delay)),
        atRisk:
          booking.status !== 'cancelled' &&
          booking.departsAt.getTime() > now &&
          connectionAtRisk(first.arrivesAt, first.delay, booking.departsAt, nextDelay),
      });
    }
    return result;
  }

  /**
   * The company announced `delayMinutes` for `tripId` (0: back on time). Warns, once per delay,
   * the passengers whose next leg may now be missed, with the soonest other departure.
   * Returns how many were warned.
   */
  async notifyDelay(tripId: string, delayMinutes: number): Promise<number> {
    const db = this.database.db;
    if (delayMinutes === 0) {
      // On time again: a later delay warns again.
      const ids = await db
        .select({ id: bookings.id })
        .from(bookings)
        .innerJoin(trips, eq(trips.id, bookings.tripId))
        .where(eq(trips.id, tripId));
      if (ids.length) {
        await db
          .update(bookings)
          .set({ connectionNoticeDelay: null })
          .where(
            inArray(
              bookings.connectsFromBookingId,
              ids.map((b) => b.id),
            ),
          );
      }
      return 0;
    }
    const firsts = await db
      .select({
        id: bookings.id,
        arrivesAt: bookings.arrivesAt,
        routeName: routes.name,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(and(eq(bookings.tripId, tripId), alive()));
    if (!firsts.length) return 0;
    const nexts = await db
      .select({ booking: bookings, nextDelay: trips.delayMinutes })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          inArray(
            bookings.connectsFromBookingId,
            firsts.map((f) => f.id),
          ),
          alive(),
          gt(bookings.departsAt, new Date()),
        ),
      );
    let warned = 0;
    for (const { booking, nextDelay } of nexts) {
      const first = firsts.find((f) => f.id === booking.connectsFromBookingId)!;
      if (!connectionAtRisk(first.arrivesAt, delayMinutes, booking.departsAt, nextDelay)) continue;
      // One UPDATE … RETURNING decides who warns, so several API instances warn once.
      const [claimed] = await db
        .update(bookings)
        .set({ connectionNoticeDelay: delayMinutes })
        .where(
          and(
            eq(bookings.id, booking.id),
            or(
              isNull(bookings.connectionNoticeDelay),
              ne(bookings.connectionNoticeDelay, delayMinutes),
            ),
          ),
        )
        .returning({ id: bookings.id });
      if (!claimed) continue;
      const arrival = expectedArrival(first.arrivesAt, delayMinutes);
      const [route] = await db
        .select({ name: routes.name })
        .from(trips)
        .innerJoin(routes, eq(routes.id, trips.routeId))
        .where(eq(trips.id, booking.tripId));
      const soonest = (await this.otherDepartures(booking, arrival))[0];
      this.notifications.send({
        kind: 'connection_at_risk',
        userIds: [booking.userId],
        app: 'passenger',
        reference: { key: 'bookingId', id: booking.id },
        text: (m, locale) =>
          m.connectionAtRisk(
            first.routeName,
            departureText(arrival, locale),
            route?.name ?? '',
            departureText(booking.departsAt, locale),
            soonest ? departureText(new Date(soonest.departsAt), locale) : null,
          ),
      });
      warned += 1;
    }
    return warned;
  }

  /** Other departures to finish the journey after a late first leg (`GET /me/bookings/:id/connection-alternatives`). */
  async alternatives(userId: string, bookingId: string): Promise<ConnectionAlternatives> {
    const [booking] = await this.database.db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
    if (!booking) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
    const [connection] = [...(await this.connectionsFor([booking])).values()];
    if (!connection) {
      throw new ApiException('NOT_FOUND', 'This booking connects to nothing', HttpStatus.NOT_FOUND);
    }
    const arrival = new Date(connection.expectedArrival);
    return {
      expectedArrival: connection.expectedArrival,
      departures: await this.otherDepartures(booking, arrival),
    };
  }

  /** Bookable departures on the booking's own stops that leave after the change margin. */
  private async otherDepartures(
    booking: Pick<BookingRow, 'tripId' | 'fromStopId' | 'toStopId' | 'departsAt'>,
    arrival: Date,
  ) {
    const earliest = arrival.getTime() + CONNECTION_MARGIN_MINUTES * 60_000;
    const day = toNetworkIso(booking.departsAt).slice(0, 10);
    const [own] = await this.database.db
      .select({ scheduleId: trips.scheduleId, serviceDate: trips.serviceDate })
      .from(trips)
      .where(eq(trips.id, booking.tripId));
    const found = [];
    for (const date of [day, addDays(day, 1)]) {
      try {
        found.push(...(await this.search.departures(booking.fromStopId, booking.toStopId, date)));
      } catch {
        // A day outside the search window (past or too far) simply has none.
      }
    }
    return found
      .filter(
        (d) =>
          Date.parse(d.departsAt) >= earliest &&
          d.seatsAvailable > 0 &&
          d.fare !== null &&
          d.serviceNotice === null &&
          !(d.scheduleId === own?.scheduleId && d.serviceDate === own?.serviceDate),
      )
      .sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt))
      .slice(0, MAX_ALTERNATIVES);
  }
}
