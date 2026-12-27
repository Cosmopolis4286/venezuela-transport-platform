import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PARCEL_CODE_ALPHABET,
  PARCEL_CODE_LENGTH,
  PARCEL_MOVE_FROM,
  normalizeParcelCode,
  type CreateParcelRequest,
  type Parcel,
  type ParcelMoveRequest,
  type ParcelStatus,
  type ParcelTracking,
  type DriverParcel,
} from '@vtp/shared-types';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AppConfigService } from '../../config/app-config.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes, routeStops, stops } from '../network/network.schema.js';
import { tripStopArrivals, trips, type TripRow } from '../bookings/bookings.schema.js';
import { TripsService } from '../bookings/trips.service.js';
import { LiveMapService } from '../dispatch/live-map.service.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { parcels, type ParcelRow } from './parcels.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Parcel not found', HttpStatus.NOT_FOUND);

function newCode(): string {
  return Array.from(
    { length: PARCEL_CODE_LENGTH },
    () => PARCEL_CODE_ALPHABET[randomInt(PARCEL_CODE_ALPHABET.length)]!,
  ).join('');
}

/** Wrong delivery PINs tolerated per parcel in the lock window (ADR-207). */
const PIN_MAX_FAILURES = 5;
const PIN_LOCK_MINUTES = 60;

const newPin = () => String(randomInt(10000)).padStart(4, '0');

/** Parcels sent on an operator's routes (ADR-126). */
@Injectable()
export class ParcelsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly tripsService: TripsService,
    private readonly config: AppConfigService,
    private readonly liveMap: LiveMapService,
  ) {}

  async create(
    access: OrganizationAccess,
    input: CreateParcelRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Parcel> {
    const organizationId = access.organization.id;
    const [route] = await this.database.db
      .select({ id: routes.id, status: routes.status })
      .from(routes)
      .where(and(eq(routes.id, input.routeId), eq(routes.organizationId, organizationId)));
    if (!route) throw new ApiException('NOT_FOUND', 'Route not found', HttpStatus.NOT_FOUND);
    if (route.status !== 'active') throw invalid('The route is not published');
    const hasSchedule = input.scheduleId !== undefined || input.serviceDate !== undefined;
    if (input.tripId && hasSchedule) {
      throw invalid('Choose an existing departure or a schedule and date, not both');
    }
    if (hasSchedule && (!input.scheduleId || !input.serviceDate)) {
      throw invalid('Schedule and service date must be provided together');
    }
    const onRoute = await this.database.db
      .select({ stopId: routeStops.stopId, sequence: routeStops.sequence })
      .from(routeStops)
      .where(
        and(
          eq(routeStops.routeId, route.id),
          inArray(routeStops.stopId, [input.fromStopId, input.toStopId]),
        ),
      );
    const from = onRoute.find((s) => s.stopId === input.fromStopId);
    const to = onRoute.find((s) => s.stopId === input.toStopId);
    if (!from || !to || from.sequence >= to.sequence) {
      throw invalid('Choose two stops of the route, in the direction of travel');
    }
    const amount = Number(input.amount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) throw invalid('The amount must be more than zero');

    let trip: TripRow | undefined;
    let scheduleId = input.scheduleId;
    let serviceDate = input.serviceDate;
    if (input.tripId) {
      const [existing] = await this.database.db
        .select()
        .from(trips)
        .where(and(eq(trips.id, input.tripId), eq(trips.organizationId, organizationId)));
      if (!existing) throw new ApiException('NOT_FOUND', 'Trip not found', HttpStatus.NOT_FOUND);
      if (existing.routeId !== route.id) {
        throw invalid('The selected departure does not belong to this route');
      }
      trip = existing;
      scheduleId = existing.scheduleId;
      serviceDate = existing.serviceDate;
    }
    if (scheduleId && serviceDate) {
      const departure = await this.tripsService.resolve(
        scheduleId,
        serviceDate,
        input.fromStopId,
        input.toStopId,
      );
      if (departure.route.id !== route.id) {
        throw invalid('The selected departure does not belong to this route');
      }
      if (Date.parse(departure.occurrence.departsAt) <= Date.now()) {
        throw ApiException.conflict('The selected departure has already passed this parcel stop');
      }
      if (!trip) trip = await this.tripsService.ensure(organizationId, scheduleId, serviceDate);
    }
    const tripId = trip?.id ?? null;

    // Serialize registration with departure cancellation. If registration wins, cancellation
    // sees and cancels the parcel; if cancellation wins, registration sees the cancelled trip.
    for (let attempt = 0; attempt < 5; attempt++) {
      const [row] = await this.database.db.transaction(async (tx) => {
        if (tripId) {
          const [locked] = await tx.select().from(trips).where(eq(trips.id, tripId)).for('update');
          if (!locked || locked.status !== 'scheduled' || locked.departedAt || locked.arrivedAt) {
            throw ApiException.conflict('The selected departure is no longer available');
          }
          if (this.config.get('DEPARTURE_CONFIRMATION_REQUIRED') && !locked.confirmedAt) {
            throw ApiException.conflict(
              'The carrier has not confirmed this departure',
              'DEPARTURE_NOT_CONFIRMED',
            );
          }
          if (locked.vehicleId) {
            const [vehicle] = await tx
              .select({ active: vehicles.active, availability: vehicles.availability })
              .from(vehicles)
              .where(eq(vehicles.id, locked.vehicleId))
              .for('share');
            if (!vehicle?.active || vehicle.availability !== 'available') {
              throw ApiException.conflict(
                'The assigned vehicle is unavailable',
                'VEHICLE_UNAVAILABLE',
              );
            }
          }
          const [originArrival] = await tx
            .select({ stopId: tripStopArrivals.stopId })
            .from(tripStopArrivals)
            .where(
              and(
                eq(tripStopArrivals.tripId, tripId),
                eq(tripStopArrivals.stopId, input.fromStopId),
              ),
            );
          if (originArrival) {
            throw ApiException.conflict('The driver has already arrived at the parcel origin');
          }
        }
        return tx
          .insert(parcels)
          .values({
            code: newCode(),
            pin: newPin(),
            organizationId,
            routeId: route.id,
            tripId,
            fromStopId: input.fromStopId,
            toStopId: input.toStopId,
            senderName: input.senderName.trim(),
            senderPhone: input.senderPhone.trim(),
            receiverName: input.receiverName.trim(),
            receiverPhone: input.receiverPhone.trim(),
            description: input.description.trim(),
            size: input.size,
            amount: amount.toFixed(2),
            currency: input.currency,
            payer: input.payer,
            registeredByUserId: actor.user.id,
          })
          .onConflictDoNothing({ target: parcels.code })
          .returning();
      });
      if (!row) continue;
      await this.record('parcel.registered', row.id, actor, meta, {
        organizationId,
        amount: row.amount,
        currency: row.currency,
      });
      return (await this.view([row]))[0]!;
    }
    throw ApiException.conflict('Try again');
  }

  /** Only the driver assigned to this departure can see its cargo manifest. */
  async driverManifest(userId: string, tripId: string): Promise<DriverParcel[]> {
    const [assigned] = await this.database.db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.driverUserId, userId)));
    if (!assigned) {
      throw new ApiException('NOT_FOUND', 'Trip not found', HttpStatus.NOT_FOUND);
    }

    const from = alias(stops, 'parcel_from_stop');
    const to = alias(stops, 'parcel_to_stop');
    const rows = await this.database.db
      .select({
        id: parcels.id,
        code: parcels.code,
        description: parcels.description,
        size: parcels.size,
        status: parcels.status,
        from: { id: from.id, name: from.name, city: from.city },
        to: { id: to.id, name: to.name, city: to.city },
        loadedAt: parcels.loadedAt,
        arrivedAt: parcels.arrivedAt,
        createdAt: parcels.createdAt,
      })
      .from(parcels)
      .innerJoin(from, eq(from.id, parcels.fromStopId))
      .innerJoin(to, eq(to.id, parcels.toStopId))
      .where(eq(parcels.tripId, tripId))
      .orderBy(asc(parcels.createdAt));
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      description: row.description,
      size: row.size,
      status: row.status,
      from: row.from,
      to: row.to,
      loadedAt: row.loadedAt?.toISOString() ?? null,
      arrivedAt: row.arrivedAt?.toISOString() ?? null,
    }));
  }

  async list(access: OrganizationAccess, status?: ParcelStatus): Promise<Parcel[]> {
    const rows = await this.database.db
      .select()
      .from(parcels)
      .where(
        and(
          eq(parcels.organizationId, access.organization.id),
          status ? eq(parcels.status, status) : undefined,
        ),
      )
      .orderBy(desc(parcels.createdAt))
      .limit(200);
    return this.view(rows);
  }

  async move(
    access: OrganizationAccess,
    parcelId: string,
    input: ParcelMoveRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Parcel> {
    const reason = input.reason?.trim();
    if (input.to === 'cancelled' && !reason) throw invalid('Say why it is cancelled');
    const now = new Date();
    const patch =
      input.to === 'in_transit'
        ? { status: 'in_transit' as const, loadedAt: now }
        : input.to === 'arrived'
          ? { status: 'arrived' as const, arrivedAt: now }
          : { status: 'cancelled' as const, cancelledAt: now, cancelReason: reason! };
    const [row] = await this.database.db
      .update(parcels)
      .set(patch)
      .where(
        and(
          eq(parcels.id, parcelId),
          eq(parcels.organizationId, access.organization.id),
          inArray(parcels.status, [...PARCEL_MOVE_FROM[input.to]]),
        ),
      )
      .returning();
    if (!row) await this.explain(access, parcelId);
    await this.record(`parcel.${input.to}`, row!.id, actor, meta, {
      organizationId: access.organization.id,
    });
    return (await this.view([row!]))[0]!;
  }

  /** Records that the operator actually received the charge; collection is separate from delivery. */
  async collect(
    access: OrganizationAccess,
    parcelId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Parcel> {
    const [current] = await this.database.db
      .select()
      .from(parcels)
      .where(and(eq(parcels.id, parcelId), eq(parcels.organizationId, access.organization.id)));
    if (!current) throw notFound();
    if (current.status === 'cancelled') {
      throw ApiException.conflict('A cancelled parcel cannot be collected');
    }
    if (current.collectedAt) {
      throw ApiException.conflict('The parcel charge was already collected');
    }
    const [row] = await this.database.db
      .update(parcels)
      .set({ collectedAt: new Date(), collectedByUserId: actor.user.id })
      .where(
        and(
          eq(parcels.id, parcelId),
          eq(parcels.organizationId, access.organization.id),
          isNull(parcels.collectedAt),
          inArray(parcels.status, ['registered', 'in_transit', 'arrived', 'delivered']),
        ),
      )
      .returning();
    if (!row) throw ApiException.conflict('The parcel changed; reload and try again');
    await this.record('parcel.collected', row.id, actor, meta, {
      organizationId: access.organization.id,
      amount: row.amount,
      currency: row.currency,
      payer: row.payer,
    });
    return (await this.view([row]))[0]!;
  }

  /** The receiver shows the PIN; a wrong one is refused and nothing changes. */
  async deliver(
    access: OrganizationAccess,
    parcelId: string,
    pin: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<Parcel> {
    const [current] = await this.database.db
      .select()
      .from(parcels)
      .where(and(eq(parcels.id, parcelId), eq(parcels.organizationId, access.organization.id)));
    if (!current) throw notFound();
    if (current.status !== 'in_transit' && current.status !== 'arrived') {
      throw ApiException.conflict(
        current.status === 'delivered'
          ? 'The parcel was already delivered'
          : 'The parcel cannot be delivered from its current status',
      );
    }
    // Only 10,000 PINs exist: after a few wrong ones the parcel waits, so nobody can try them all
    // (ADR-207). Counted per parcel, whoever tries.
    const wrong = await this.audit.countRecent({
      actions: ['parcel.pin_failed'],
      targetId: current.id,
      since: new Date(Date.now() - PIN_LOCK_MINUTES * 60_000),
    });
    if (wrong >= PIN_MAX_FAILURES) {
      throw new ApiException(
        'RATE_LIMITED',
        'Too many wrong PINs for this parcel, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (current.pin !== pin) {
      await this.audit.record({
        action: 'parcel.pin_failed',
        actorUserId: actor.user.id,
        targetType: 'parcel',
        targetId: current.id,
        ip: meta.ip,
      });
      throw invalid('The PIN does not match');
    }
    const [row] = await this.database.db
      .update(parcels)
      .set({ status: 'delivered', deliveredAt: new Date(), deliveredByUserId: actor.user.id })
      .where(and(eq(parcels.id, parcelId), inArray(parcels.status, ['in_transit', 'arrived'])))
      .returning();
    if (!row) throw ApiException.conflict('The parcel was already delivered');
    await this.record('parcel.delivered', row.id, actor, meta, {
      organizationId: access.organization.id,
    });
    return (await this.view([row]))[0]!;
  }

  /** Public: where a parcel is, with no names, phones or contents. */
  async track(code: string): Promise<ParcelTracking> {
    const from = alias(stops, 'from_stop');
    const to = alias(stops, 'to_stop');
    const [row] = await this.database.db
      .select({
        parcel: parcels,
        operator: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        from: { name: from.name, city: from.city },
        to: { name: to.name, city: to.city },
      })
      .from(parcels)
      .innerJoin(organizations, eq(organizations.id, parcels.organizationId))
      .innerJoin(from, eq(from.id, parcels.fromStopId))
      .innerJoin(to, eq(to.id, parcels.toStopId))
      .where(eq(parcels.code, normalizeParcelCode(code)));
    if (!row) throw notFound();
    const p = row.parcel;
    return {
      code: p.code,
      status: p.status,
      size: p.size,
      operator: row.operator,
      from: row.from,
      to: row.to,
      registeredAt: p.createdAt.toISOString(),
      loadedAt: p.loadedAt?.toISOString() ?? null,
      arrivedAt: p.arrivedAt?.toISOString() ?? null,
      deliveredAt: p.deliveredAt?.toISOString() ?? null,
      cancelledAt: p.cancelledAt?.toISOString() ?? null,
      routeId: p.routeId,
      // The car is only shown while the parcel is on it (loaded, not yet at its destination).
      live: p.status === 'in_transit' ? await this.liveMap.parcelLive(p.tripId, p.toStopId) : null,
    };
  }

  /** Why a move found no row: it is not this organization's, or it is in another status. */
  private async explain(access: OrganizationAccess, parcelId: string): Promise<never> {
    const [row] = await this.database.db
      .select({ status: parcels.status })
      .from(parcels)
      .where(and(eq(parcels.id, parcelId), eq(parcels.organizationId, access.organization.id)));
    if (!row) throw notFound();
    throw ApiException.conflict(`The parcel is already ${row.status}`);
  }

  private async view(rows: ParcelRow[]): Promise<Parcel[]> {
    if (!rows.length) return [];
    const from = alias(stops, 'from_stop');
    const to = alias(stops, 'to_stop');
    const details = await this.database.db
      .select({
        id: parcels.id,
        route: { id: routes.id, name: routes.name },
        trip: {
          id: trips.id,
          serviceDate: trips.serviceDate,
          departsAt: trips.departsAt,
        },
        from: { id: from.id, name: from.name, city: from.city },
        to: { id: to.id, name: to.name, city: to.city },
      })
      .from(parcels)
      .innerJoin(routes, eq(routes.id, parcels.routeId))
      .leftJoin(trips, eq(trips.id, parcels.tripId))
      .innerJoin(from, eq(from.id, parcels.fromStopId))
      .innerJoin(to, eq(to.id, parcels.toStopId))
      .where(
        inArray(
          parcels.id,
          rows.map((r) => r.id),
        ),
      );
    const byId = new Map(details.map((d) => [d.id, d]));
    return rows.map((row) => {
      const d = byId.get(row.id)!;
      return {
        id: row.id,
        code: row.code,
        pin: row.pin,
        status: row.status,
        tripId: row.tripId,
        trip: d.trip
          ? {
              id: d.trip.id,
              serviceDate: d.trip.serviceDate,
              departsAt: d.trip.departsAt.toISOString(),
            }
          : null,
        route: d.route,
        from: d.from,
        to: d.to,
        senderName: row.senderName,
        senderPhone: row.senderPhone,
        receiverName: row.receiverName,
        receiverPhone: row.receiverPhone,
        description: row.description,
        size: row.size,
        amount: row.amount,
        currency: row.currency,
        payer: row.payer,
        registeredAt: row.createdAt.toISOString(),
        loadedAt: row.loadedAt?.toISOString() ?? null,
        arrivedAt: row.arrivedAt?.toISOString() ?? null,
        deliveredAt: row.deliveredAt?.toISOString() ?? null,
        collectedAt: row.collectedAt?.toISOString() ?? null,
        cancelledAt: row.cancelledAt?.toISOString() ?? null,
        cancelReason: row.cancelReason,
      };
    });
  }

  private record(
    action: string,
    targetId: string,
    actor: Authenticated,
    meta: RequestMeta,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      action,
      actorUserId: actor.user.id,
      targetType: 'parcel',
      targetId,
      ip: meta.ip,
      metadata,
    });
  }
}
