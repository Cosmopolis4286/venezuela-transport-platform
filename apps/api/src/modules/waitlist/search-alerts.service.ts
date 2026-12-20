import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  SEARCH_ALERT_MAX_ENTRIES,
  type CreateSearchAlertRequest,
  type SearchAlert,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { addDays, todayInVenezuela } from '../network/departures.js';
import { stops } from '../network/network.schema.js';
import { SEARCH_HORIZON_DAYS, SearchService } from '../network/search.service.js';
import { StopsService } from '../network/stops.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { searchAlerts } from './search-alerts.schema.js';

/** Alerts looked at per sweep: the rest wait for the next one. */
const SWEEP_BATCH = 200;

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

/** `19/12/2026` from `2026-12-19`: how people write dates here. */
const dayMonthYear = (date: string) => date.split('-').reverse().join('/');

/** "Avísame cuando haya salidas" on an empty search (ADR-177). */
@Injectable()
export class SearchAlertsService {
  private readonly logger = new Logger(SearchAlertsService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly search: SearchService,
    private readonly stops: StopsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Follow a search that has no departures. Asking twice is the same alert. */
  async create(userId: string, input: CreateSearchAlertRequest): Promise<SearchAlert[]> {
    const db = this.database.db;
    if (input.fromStopId === input.toStopId) {
      throw invalid('Choose different stops for origin and destination');
    }
    const today = todayInVenezuela();
    if (input.date < today || input.date > addDays(today, SEARCH_HORIZON_DAYS)) {
      throw invalid(`Search between today and ${SEARCH_HORIZON_DAYS} days ahead`);
    }
    await this.stops.assertServed([input.fromStopId, input.toStopId]);
    // Only a search that came back empty has something to wait for.
    if ((await this.search.departures(input.fromStopId, input.toStopId, input.date)).length) {
      throw ApiException.conflict(
        'There are departures that day: search them and book',
        'DEPARTURES_EXIST',
      );
    }
    const [{ total } = { total: 0 }] = await db
      .select({ total: count() })
      .from(searchAlerts)
      .where(and(eq(searchAlerts.userId, userId), isNull(searchAlerts.notifiedAt)));
    if (total >= SEARCH_ALERT_MAX_ENTRIES) {
      throw ApiException.conflict(
        'You are already waiting for too many searches',
        'TOO_MANY_ALERTS',
      );
    }
    await db
      .insert(searchAlerts)
      .values({
        userId,
        fromStopId: input.fromStopId,
        toStopId: input.toStopId,
        serviceDate: input.date,
      })
      .onConflictDoUpdate({
        target: [
          searchAlerts.userId,
          searchAlerts.fromStopId,
          searchAlerts.toStopId,
          searchAlerts.serviceDate,
        ],
        set: { notifiedAt: null, createdAt: new Date() },
      });
    return this.list(userId);
  }

  async remove(userId: string, id: string): Promise<SearchAlert[]> {
    await this.database.db
      .delete(searchAlerts)
      .where(and(eq(searchAlerts.userId, userId), eq(searchAlerts.id, id)));
    return this.list(userId);
  }

  /** What this passenger is still waiting for. */
  async list(userId: string): Promise<SearchAlert[]> {
    const from = alias(stops, 'alert_from');
    const to = alias(stops, 'alert_to');
    const rows = await this.database.db
      .select({
        id: searchAlerts.id,
        fromId: from.id,
        fromName: from.name,
        toId: to.id,
        toName: to.name,
        date: searchAlerts.serviceDate,
        createdAt: searchAlerts.createdAt,
      })
      .from(searchAlerts)
      .innerJoin(from, eq(from.id, searchAlerts.fromStopId))
      .innerJoin(to, eq(to.id, searchAlerts.toStopId))
      .where(
        and(
          eq(searchAlerts.userId, userId),
          isNull(searchAlerts.notifiedAt),
          // A day that passed has nothing left to wait for.
          lt(searchAlerts.serviceDate, addDays(todayInVenezuela(), SEARCH_HORIZON_DAYS + 1)),
        ),
      )
      .orderBy(desc(searchAlerts.createdAt));
    return rows.map((row) => ({
      id: row.id,
      from: { id: row.fromId, name: row.fromName },
      to: { id: row.toId, name: row.toName },
      date: row.date,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * Looks at the waiting alerts: those whose day passed are deleted, and each one whose search now
   * has departures is marked and notified once (marked first, so two API instances never send it
   * twice). Returns how many passengers were told.
   */
  async sweep(): Promise<number> {
    const db = this.database.db;
    const today = todayInVenezuela();
    await db.delete(searchAlerts).where(lt(searchAlerts.serviceDate, today));
    const pending = await db
      .select()
      .from(searchAlerts)
      .where(isNull(searchAlerts.notifiedAt))
      .orderBy(asc(searchAlerts.createdAt))
      .limit(SWEEP_BATCH);
    // One look per search, however many passengers wait for it.
    const searches = new Map<string, typeof pending>();
    for (const alert of pending) {
      const key = `${alert.fromStopId}|${alert.toStopId}|${alert.serviceDate}`;
      searches.set(key, [...(searches.get(key) ?? []), alert]);
    }
    let told = 0;
    for (const alerts of searches.values()) {
      const first = alerts[0]!;
      let found: number;
      try {
        found = (await this.search.departures(first.fromStopId, first.toStopId, first.serviceDate))
          .length;
      } catch (error) {
        // A stop that stopped being served, or a day outside the window: nothing to tell.
        this.logger.warn(`Search alert skipped: ${(error as Error).message}`);
        continue;
      }
      if (!found) continue;
      const claimed = await db
        .update(searchAlerts)
        .set({ notifiedAt: new Date() })
        .where(
          and(
            inArray(
              searchAlerts.id,
              alerts.map((a) => a.id),
            ),
            isNull(searchAlerts.notifiedAt),
          ),
        )
        .returning({ userId: searchAlerts.userId });
      if (!claimed.length) continue;
      const names = await db
        .select({ id: stops.id, name: stops.name })
        .from(stops)
        .where(inArray(stops.id, [first.fromStopId, first.toStopId]));
      const nameOf = (id: string) => names.find((n) => n.id === id)?.name ?? '';
      const date = dayMonthYear(first.serviceDate);
      for (const { userId } of claimed) {
        this.notifications.send({
          kind: 'departure_available',
          userIds: [userId],
          app: 'passenger',
          text: (m) => m.departureAvailable(nameOf(first.fromStopId), nameOf(first.toStopId), date),
        });
      }
      told += claimed.length;
    }
    return told;
  }
}
