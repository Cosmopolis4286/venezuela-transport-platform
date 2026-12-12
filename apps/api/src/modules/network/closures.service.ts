import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CLOSURE_MAX_DAYS_AHEAD,
  CLOSURE_REASON_MAX,
  CLOSURE_REASON_MIN,
  todayInVenezuela,
  type CreateClosureRequest,
  type ScheduleClosure,
} from '@vtp/shared-types';
import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { addDays, isCalendarDate } from './departures.js';
import { routeClosures, routeSchedules, routes } from './network.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/**
 * Days a route (or one departure) does not run, set ahead of time (ADR-085). Searches, bookings,
 * the dispatch board and the GTFS feed skip them. A day that already has passengers is refused:
 * the company cancels that departure first, which refunds them.
 */
@Injectable()
export class ClosuresService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(access: OrganizationAccess, routeId: string): Promise<ScheduleClosure[]> {
    await this.requireRoute(access, routeId);
    const rows = await this.database.db
      .select()
      .from(routeClosures)
      .where(
        and(eq(routeClosures.routeId, routeId), gte(routeClosures.serviceDate, todayInVenezuela())),
      )
      .orderBy(asc(routeClosures.serviceDate));
    return rows.map(toClosure);
  }

  async create(
    access: OrganizationAccess,
    routeId: string,
    input: CreateClosureRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<ScheduleClosure> {
    await this.requireRoute(access, routeId);
    const reason = input.reason.trim();
    if (reason.length < CLOSURE_REASON_MIN || reason.length > CLOSURE_REASON_MAX) {
      throw invalid(`Explain why in ${CLOSURE_REASON_MIN} to ${CLOSURE_REASON_MAX} characters`);
    }
    const today = todayInVenezuela();
    if (
      !isCalendarDate(input.serviceDate) ||
      input.serviceDate < today ||
      input.serviceDate > addDays(today, CLOSURE_MAX_DAYS_AHEAD)
    ) {
      throw invalid('Pick a date from today up to a year ahead');
    }
    const db = this.database.db;
    if (input.scheduleId) {
      const [schedule] = await db
        .select({ id: routeSchedules.id })
        .from(routeSchedules)
        .where(and(eq(routeSchedules.id, input.scheduleId), eq(routeSchedules.routeId, routeId)));
      if (!schedule) throw notFound('Schedule not found');
    }
    // Passengers already booked that day: the departure is cancelled first (refunds them).
    const [booked] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          eq(trips.routeId, routeId),
          eq(trips.serviceDate, input.serviceDate),
          input.scheduleId ? eq(trips.scheduleId, input.scheduleId) : undefined,
          inArray(bookings.status, ['held', 'confirmed']),
        ),
      )
      .limit(1);
    if (booked) {
      throw ApiException.conflict('Passengers already booked that day', 'CLOSURE_HAS_BOOKINGS');
    }
    let row;
    try {
      [row] = await db
        .insert(routeClosures)
        .values({
          routeId,
          scheduleId: input.scheduleId ?? null,
          serviceDate: input.serviceDate,
          reason,
          createdBy: actor.user.id,
        })
        .returning();
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if (e.code === '23505' || e.cause?.code === '23505') {
        throw ApiException.conflict('That day is already closed', 'CLOSURE_EXISTS');
      }
      throw error;
    }
    await this.audit.record({
      action: 'route.closure_added',
      actorUserId: actor.user.id,
      targetType: 'route',
      targetId: routeId,
      ip: meta.ip,
      metadata: {
        organizationId: access.organization.id,
        serviceDate: input.serviceDate,
        scheduleId: input.scheduleId,
        reason,
      },
    });
    return toClosure(row!);
  }

  async remove(
    access: OrganizationAccess,
    routeId: string,
    closureId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    await this.requireRoute(access, routeId);
    const [removed] = await this.database.db
      .delete(routeClosures)
      .where(and(eq(routeClosures.id, closureId), eq(routeClosures.routeId, routeId)))
      .returning();
    if (!removed) throw notFound('Closure not found');
    await this.audit.record({
      action: 'route.closure_removed',
      actorUserId: actor.user.id,
      targetType: 'route',
      targetId: routeId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, serviceDate: removed.serviceDate },
    });
  }

  private async requireRoute(access: OrganizationAccess, routeId: string): Promise<void> {
    const [route] = await this.database.db
      .select({ id: routes.id })
      .from(routes)
      .where(and(eq(routes.id, routeId), eq(routes.organizationId, access.organization.id)));
    if (!route) throw notFound('Route not found');
  }
}

function toClosure(row: typeof routeClosures.$inferSelect): ScheduleClosure {
  return {
    id: row.id,
    routeId: row.routeId,
    scheduleId: row.scheduleId,
    serviceDate: row.serviceDate,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}
