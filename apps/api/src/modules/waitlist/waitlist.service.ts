import { HttpStatus, Injectable } from '@nestjs/common';
import {
  WAITLIST_HISTORY_DAYS,
  WAITLIST_MAX_ENTRIES,
  WAITLIST_SUGGESTIONS_MAX,
  type WaitlistEntry,
  type WaitlistResumedEntry,
  type WaitlistSuggestion,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, gte, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { routes } from '../network/network.schema.js';
import { serviceNoticeOf } from '../network/routes.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { routeWaitlist } from './waitlist.schema.js';

/** "Avísame cuando vuelva el servicio" (ADR-131). */
@Injectable()
export class WaitlistService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Join the list of a route that is not running now. Joining twice is the same entry. */
  async join(userId: string, routeId: string): Promise<WaitlistEntry[]> {
    const db = this.database.db;
    const [route] = await db
      .select({ id: routes.id, status: routes.status, notice: routes.serviceNoticeAt })
      .from(routes)
      .where(eq(routes.id, routeId));
    if (!route || route.status !== 'active') {
      throw new ApiException('NOT_FOUND', 'Route not found', HttpStatus.NOT_FOUND);
    }
    if (!route.notice) {
      throw ApiException.conflict('The route is running: you can book it now');
    }
    const [{ total } = { total: 0 }] = await db
      .select({ total: count() })
      .from(routeWaitlist)
      .where(and(eq(routeWaitlist.userId, userId), isNull(routeWaitlist.notifiedAt)));
    const [mine] = await db
      .select({ routeId: routeWaitlist.routeId })
      .from(routeWaitlist)
      .where(and(eq(routeWaitlist.userId, userId), eq(routeWaitlist.routeId, routeId)));
    if (!mine && total >= WAITLIST_MAX_ENTRIES) {
      throw ApiException.conflict('You are already waiting for too many routes');
    }
    await db
      .insert(routeWaitlist)
      .values({ userId, routeId })
      .onConflictDoUpdate({
        target: [routeWaitlist.userId, routeWaitlist.routeId],
        set: { notifiedAt: null, createdAt: new Date() },
      });
    return this.list(userId);
  }

  async leave(userId: string, routeId: string): Promise<WaitlistEntry[]> {
    await this.database.db
      .delete(routeWaitlist)
      .where(and(eq(routeWaitlist.userId, userId), eq(routeWaitlist.routeId, routeId)));
    return this.list(userId);
  }

  /** What this passenger is still waiting for. */
  async list(userId: string): Promise<WaitlistEntry[]> {
    const rows = await this.database.db
      .select({
        routeId: routes.id,
        routeName: routes.name,
        organizationName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        serviceNoticeReason: routes.serviceNoticeReason,
        serviceNoticeAt: routes.serviceNoticeAt,
        joinedAt: routeWaitlist.createdAt,
      })
      .from(routeWaitlist)
      .innerJoin(routes, eq(routes.id, routeWaitlist.routeId))
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(and(eq(routeWaitlist.userId, userId), isNull(routeWaitlist.notifiedAt)))
      .orderBy(desc(routeWaitlist.createdAt));
    return rows.map((row) => ({
      routeId: row.routeId,
      routeName: row.routeName,
      organizationName: row.organizationName,
      notice: serviceNoticeOf(row),
      joinedAt: row.joinedAt.toISOString(),
    }));
  }

  /** Routes the passenger waited for that run again and were told about, kept for a while. */
  async resumed(userId: string): Promise<WaitlistResumedEntry[]> {
    const since = new Date(Date.now() - WAITLIST_HISTORY_DAYS * 86_400_000);
    const rows = await this.database.db
      .select({
        routeId: routes.id,
        routeName: routes.name,
        organizationName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        joinedAt: routeWaitlist.createdAt,
        notifiedAt: routeWaitlist.notifiedAt,
      })
      .from(routeWaitlist)
      .innerJoin(routes, eq(routes.id, routeWaitlist.routeId))
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routeWaitlist.userId, userId),
          isNotNull(routeWaitlist.notifiedAt),
          gte(routeWaitlist.notifiedAt, since),
        ),
      )
      .orderBy(desc(routeWaitlist.notifiedAt));
    return rows.map((row) => ({
      routeId: row.routeId,
      routeName: row.routeName,
      organizationName: row.organizationName,
      joinedAt: row.joinedAt.toISOString(),
      notifiedAt: row.notifiedAt!.toISOString(),
    }));
  }

  /** Active routes that are not running now and the passenger is not waiting for: the longest stopped first. */
  async suggestions(userId: string): Promise<WaitlistSuggestion[]> {
    const rows = await this.database.db
      .select({
        routeId: routes.id,
        routeName: routes.name,
        organizationName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        serviceNoticeReason: routes.serviceNoticeReason,
        serviceNoticeAt: routes.serviceNoticeAt,
      })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routes.status, 'active'),
          isNotNull(routes.serviceNoticeAt),
          isNotNull(routes.serviceNoticeReason),
          notExists(
            this.database.db
              .select({ one: sql`1` })
              .from(routeWaitlist)
              .where(
                and(
                  eq(routeWaitlist.routeId, routes.id),
                  eq(routeWaitlist.userId, userId),
                  isNull(routeWaitlist.notifiedAt),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(routes.serviceNoticeAt))
      .limit(WAITLIST_SUGGESTIONS_MAX);
    return rows.flatMap((row) => {
      const notice = serviceNoticeOf(row);
      return notice
        ? [
            {
              routeId: row.routeId,
              routeName: row.routeName,
              organizationName: row.organizationName,
              notice,
            },
          ]
        : [];
    });
  }

  /**
   * The route runs again: tell each waiting passenger once. Marked before sending so two instances
   * never notify the same person twice.
   */
  async routeResumed(routeId: string, routeName: string): Promise<number> {
    const waiting = await this.database.db
      .update(routeWaitlist)
      .set({ notifiedAt: new Date() })
      .where(and(eq(routeWaitlist.routeId, routeId), isNull(routeWaitlist.notifiedAt)))
      .returning({ userId: routeWaitlist.userId });
    for (const { userId } of waiting) {
      this.notifications.send({
        kind: 'service_resumed',
        userIds: [userId],
        app: 'passenger',
        text: (m) => m.serviceResumed(routeName),
      });
    }
    return waiting.length;
  }
}
