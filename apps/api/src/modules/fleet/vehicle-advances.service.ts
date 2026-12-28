import { HttpStatus, Injectable } from '@nestjs/common';
import {
  RECENT_DRIVER_DAYS,
  VEHICLE_ADVANCES_LIMIT,
  addDaysIso,
  type RecentDriver,
  toNetworkIso,
  type CreateVehicleAdvanceRequest,
  type VehicleAdvance,
} from '@vtp/shared-types';
import { and, desc, eq, gte } from 'drizzle-orm';
import { trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { todayInVenezuela } from '../network/departures.js';
import { vehicles } from './fleet.schema.js';
import { vehicleDriverAdvances } from './vehicle-advances.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (what: string) =>
  new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);

/** What the company handed the drivers of a vehicle ahead of their share (ADR-328). */
@Injectable()
export class VehicleAdvancesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The newest `VEHICLE_ADVANCES_LIMIT` advances of one vehicle of the organization. */
  async list(organizationId: string, vehicleId: string): Promise<VehicleAdvance[]> {
    await this.assertVehicle(organizationId, vehicleId);
    const rows = await this.database.db
      .select()
      .from(vehicleDriverAdvances)
      .where(
        and(
          eq(vehicleDriverAdvances.organizationId, organizationId),
          eq(vehicleDriverAdvances.vehicleId, vehicleId),
        ),
      )
      .orderBy(desc(vehicleDriverAdvances.givenOn), desc(vehicleDriverAdvances.createdAt))
      .limit(VEHICLE_ADVANCES_LIMIT);
    return rows.map(toAdvance);
  }

  async create(
    organizationId: string,
    vehicleId: string,
    input: CreateVehicleAdvanceRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<VehicleAdvance> {
    await this.assertVehicle(organizationId, vehicleId);
    if (input.givenOn > todayInVenezuela()) throw invalid('The date cannot be in the future');
    if (Number(input.amount) <= 0) throw invalid('The amount must be greater than zero');
    const linked = input.driverUserId
      ? await this.recentDriver(organizationId, input.driverUserId)
      : null;
    if (input.driverUserId && !linked)
      throw invalid('That person has not driven for this company lately');
    const [row] = await this.database.db
      .insert(vehicleDriverAdvances)
      .values({
        organizationId,
        vehicleId,
        amount: Number(input.amount).toFixed(2),
        currency: input.currency,
        givenOn: input.givenOn,
        driverName: linked
          ? `${linked.firstName} ${linked.lastName}`.trim()
          : input.driverName?.trim() || null,
        driverUserId: linked?.id ?? null,
        note: input.note?.trim() || null,
        createdByUserId: auth.user.id,
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.driver_advance_created',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: {
        organizationId,
        amount: row!.amount,
        currency: input.currency,
        givenOn: input.givenOn,
      },
    });
    return toAdvance(row!);
  }

  async remove(
    organizationId: string,
    vehicleId: string,
    advanceId: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const removed = await this.database.db
      .delete(vehicleDriverAdvances)
      .where(
        and(
          eq(vehicleDriverAdvances.id, advanceId),
          eq(vehicleDriverAdvances.vehicleId, vehicleId),
          eq(vehicleDriverAdvances.organizationId, organizationId),
        ),
      )
      .returning();
    const [row] = removed;
    if (!row) throw notFound('Advance');
    await this.audit.record({
      action: 'vehicle.driver_advance_removed',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: {
        organizationId,
        amount: row.amount,
        currency: row.currency,
        givenOn: row.givenOn,
      },
    });
  }

  /** Who drove one of the company's departures in the last `RECENT_DRIVER_DAYS` days. */
  async recentDrivers(organizationId: string, vehicleId: string): Promise<RecentDriver[]> {
    await this.assertVehicle(organizationId, vehicleId);
    const rows = await this.drivers(organizationId);
    return rows.map((u) => ({ userId: u.id, name: `${u.firstName} ${u.lastName}`.trim() }));
  }

  private async recentDriver(organizationId: string, userId: string) {
    return (await this.drivers(organizationId)).find((u) => u.id === userId) ?? null;
  }

  private drivers(organizationId: string) {
    return this.database.db
      .selectDistinct({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(trips)
      .innerJoin(users, eq(users.id, trips.driverUserId))
      .where(
        and(
          eq(trips.organizationId, organizationId),
          gte(trips.serviceDate, addDaysIso(todayInVenezuela(), -RECENT_DRIVER_DAYS)),
        ),
      )
      .orderBy(users.firstName, users.lastName)
      .limit(100);
  }

  private async assertVehicle(organizationId: string, vehicleId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!row) throw notFound('Vehicle');
  }
}

function toAdvance(row: typeof vehicleDriverAdvances.$inferSelect): VehicleAdvance {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    amount: row.amount,
    currency: row.currency,
    givenOn: row.givenOn,
    driverName: row.driverName,
    driverUserId: row.driverUserId,
    note: row.note,
    createdAt: toNetworkIso(row.createdAt),
  };
}
