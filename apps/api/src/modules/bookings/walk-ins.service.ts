import { HttpStatus, Injectable } from '@nestjs/common';
import { MAX_WALK_INS_PER_TRIP, type RecordWalkInRequest, type WalkIn } from '@vtp/shared-types';
import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routeStops } from '../network/network.schema.js';
import { StopsService } from '../network/stops.service.js';
import { trips, tripWalkIns, type TripWalkInRow } from './bookings.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/**
 * Passengers written down at the terminal with no booking (ADR-319): the paper "listín" kept with
 * the trip's manifest. No seat, ticket, payment or service fee: it is only the list.
 */
@Injectable()
export class WalkInsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly stops: StopsService,
  ) {}

  async record(
    organizationId: string,
    tripId: string,
    input: RecordWalkInRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<WalkIn> {
    const [trip] = await this.database.db
      .select({
        id: trips.id,
        routeId: trips.routeId,
        status: trips.status,
        arrivedAt: trips.arrivedAt,
      })
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.organizationId, organizationId)));
    if (!trip) throw notFound('Trip not found');
    if (trip.status === 'cancelled' || trip.arrivedAt) {
      throw invalid('The trip is cancelled or already arrived');
    }
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    if (!firstName || !lastName) throw invalid('Write the first and last name');
    // The document comes whole or not at all.
    const hasDocument = Boolean(input.documentType) || Boolean(input.documentNumber?.trim());
    if (hasDocument && (!input.documentType || !input.documentNumber?.trim())) {
      throw invalid('Give the document type and number, or neither');
    }
    if (Boolean(input.fromStopId) !== Boolean(input.toStopId)) {
      throw invalid('Give both stops, or neither for the whole trip');
    }
    if (input.fromStopId && input.toStopId) {
      const onRoute = await this.database.db
        .select({ stopId: routeStops.stopId, sequence: routeStops.sequence })
        .from(routeStops)
        .where(
          and(
            eq(routeStops.routeId, trip.routeId),
            inArray(routeStops.stopId, [input.fromStopId, input.toStopId]),
          ),
        );
      const from = onRoute.find((s) => s.stopId === input.fromStopId);
      const to = onRoute.find((s) => s.stopId === input.toStopId);
      if (!from || !to || from.sequence >= to.sequence) {
        throw invalid('Choose two stops of the route, in the direction of travel');
      }
    }
    const [counted] = await this.database.db
      .select({ total: count() })
      .from(tripWalkIns)
      .where(and(eq(tripWalkIns.tripId, tripId), isNull(tripWalkIns.voidedAt)));
    if ((counted?.total ?? 0) >= MAX_WALK_INS_PER_TRIP) {
      throw invalid(`At most ${MAX_WALK_INS_PER_TRIP} passengers without a booking per trip`);
    }
    const [row] = await this.database.db
      .insert(tripWalkIns)
      .values({
        organizationId,
        tripId,
        firstName,
        lastName,
        documentType: hasDocument ? input.documentType! : null,
        documentNumber: hasDocument
          ? input.documentNumber!.replace(/[\s.-]/g, '').toUpperCase()
          : null,
        fromStopId: input.fromStopId ?? null,
        toStopId: input.toStopId ?? null,
        recordedByUserId: actor.user.id,
      })
      .returning();
    await this.log('trip_walk_in.recorded', row!.id, actor, meta, { organizationId, tripId });
    return (await this.view([row!]))[0]!;
  }

  /** A mistaken line: voided with a reason, never deleted. */
  async void(
    organizationId: string,
    tripId: string,
    walkInId: string,
    reason: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<WalkIn> {
    const [row] = await this.database.db
      .update(tripWalkIns)
      .set({ voidedAt: new Date(), voidReason: reason.trim() })
      .where(
        and(
          eq(tripWalkIns.id, walkInId),
          eq(tripWalkIns.tripId, tripId),
          eq(tripWalkIns.organizationId, organizationId),
          isNull(tripWalkIns.voidedAt),
        ),
      )
      .returning();
    if (!row) throw notFound('Passenger not found');
    await this.log('trip_walk_in.voided', row.id, actor, meta, { organizationId, tripId });
    return (await this.view([row]))[0]!;
  }

  /** Every line of a trip, voided ones included, oldest first. */
  async ofTrip(organizationId: string, tripId: string): Promise<WalkIn[]> {
    const rows = await this.database.db
      .select()
      .from(tripWalkIns)
      .where(and(eq(tripWalkIns.tripId, tripId), eq(tripWalkIns.organizationId, organizationId)))
      .orderBy(asc(tripWalkIns.createdAt));
    return this.view(rows);
  }

  private async view(rows: TripWalkInRow[]): Promise<WalkIn[]> {
    if (!rows.length) return [];
    const stopIds = [
      ...new Set(
        rows.flatMap((r) => [r.fromStopId, r.toStopId]).filter((id): id is string => !!id),
      ),
    ];
    const summaries = stopIds.length ? await this.stops.summaries(stopIds) : new Map();
    const who = await this.database.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(
        inArray(users.id, [
          ...new Set(rows.map((r) => r.recordedByUserId).filter((id): id is string => !!id)),
        ]),
      );
    const names = new Map(who.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
    return rows.map((r) => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      documentType: r.documentType,
      documentNumber: r.documentNumber,
      from: r.fromStopId ? (summaries.get(r.fromStopId) ?? null) : null,
      to: r.toStopId ? (summaries.get(r.toStopId) ?? null) : null,
      recordedAt: r.createdAt.toISOString(),
      recordedBy: (r.recordedByUserId && names.get(r.recordedByUserId)) || '—',
      voidedAt: r.voidedAt?.toISOString() ?? null,
      voidReason: r.voidReason,
    }));
  }

  private log(
    action: string,
    targetId: string,
    actor: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'trip_walk_in',
      targetId,
      ip: meta.ip,
      metadata,
    });
  }
}
