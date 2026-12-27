import { Injectable, NotFoundException } from '@nestjs/common';
import { todayInVenezuela, type RouteDayStatus } from '@vtp/shared-types';
import { and, eq, isNotNull, isNull, or } from 'drizzle-orm';
import { TtlCache } from '../../common/ttl-cache.js';
import { DatabaseService } from '../../database/database.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { routeClosures, routeSchedules, routes } from './network.schema.js';
import { routeStatusToday, type StatusTrip } from './route-status.js';
import { serviceNoticeOf } from './routes.service.js';

/** Many people look at the same route: a short cache keeps it to one set of queries per half minute. */
const CACHE_MS = 30_000;

/** «¿Está funcionando esta ruta hoy?» (ADR-308). */
@Injectable()
export class RouteStatusService {
  private readonly cache = new TtlCache<RouteDayStatus>(CACHE_MS, 500);

  constructor(private readonly database: DatabaseService) {}

  /** Public: the status of a published route of an approved organization. */
  async of(routeId: string): Promise<RouteDayStatus> {
    return this.cache.get(routeId, () => this.compute(routeId));
  }

  private async compute(routeId: string): Promise<RouteDayStatus> {
    const db = this.database.db;
    const [route] = await db
      .select({
        serviceNoticeReason: routes.serviceNoticeReason,
        serviceNoticeAt: routes.serviceNoticeAt,
      })
      .from(routes)
      .innerJoin(organizations, eq(organizations.id, routes.organizationId))
      .where(
        and(
          eq(routes.id, routeId),
          eq(routes.status, 'active'),
          eq(organizations.status, 'active'),
        ),
      );
    if (!route) throw new NotFoundException('Route not found');
    const now = new Date();
    const today = todayInVenezuela(now);
    const [schedules, closures, tripRows] = await Promise.all([
      db
        .select()
        .from(routeSchedules)
        .where(and(eq(routeSchedules.routeId, routeId), eq(routeSchedules.active, true))),
      db
        .select({ scheduleId: routeClosures.scheduleId })
        .from(routeClosures)
        .where(and(eq(routeClosures.routeId, routeId), eq(routeClosures.serviceDate, today))),
      // Today's trips, and any that left earlier and have not arrived (a night bus).
      db
        .select({
          scheduleId: trips.scheduleId,
          status: trips.status,
          delayMinutes: trips.delayMinutes,
          departedAt: trips.departedAt,
          arrivedAt: trips.arrivedAt,
        })
        .from(trips)
        .where(
          and(
            eq(trips.routeId, routeId),
            or(
              eq(trips.serviceDate, today),
              and(isNotNull(trips.departedAt), isNull(trips.arrivedAt)),
            ),
          ),
        ),
    ]);
    const closedScheduleIds = new Set<string>();
    for (const closure of closures) {
      if (closure.scheduleId) closedScheduleIds.add(closure.scheduleId);
      else for (const schedule of schedules) closedScheduleIds.add(schedule.id);
    }
    const status = routeStatusToday({
      now,
      today,
      notice: serviceNoticeOf(route),
      schedules,
      closedScheduleIds,
      trips: tripRows.map((t): StatusTrip => ({
        scheduleId: t.scheduleId,
        cancelled: t.status === 'cancelled',
        delayMinutes: t.delayMinutes,
        departed: t.departedAt !== null,
        arrived: t.arrivedAt !== null,
      })),
    });
    return { routeId, notice: serviceNoticeOf(route), ...status };
  }
}
