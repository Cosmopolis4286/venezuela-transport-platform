import { HttpStatus, Injectable } from '@nestjs/common';
import {
  toNetworkIso,
  type BalanceSettlement,
  type CreateBalanceSettlementRequest,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { vehicles } from './fleet.schema.js';
import { vehicleBalanceSettlements } from './vehicle-settlements.schema.js';

/** Squaring up the account between a vehicle's owner and its driver (ADR-330). */
@Injectable()
export class VehicleSettlementsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async create(
    organizationId: string,
    vehicleId: string,
    input: CreateBalanceSettlementRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<BalanceSettlement> {
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!vehicle) throw new ApiException('NOT_FOUND', 'Vehicle not found', HttpStatus.NOT_FOUND);
    const [row] = await this.database.db
      .insert(vehicleBalanceSettlements)
      .values({
        organizationId,
        vehicleId,
        throughDay: input.throughDay,
        note: input.note?.trim() || null,
        createdByUserId: auth.user.id,
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.balance_settled',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { organizationId, throughDay: input.throughDay },
    });
    return toSettlement(row!);
  }

  async remove(
    organizationId: string,
    vehicleId: string,
    settlementId: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .delete(vehicleBalanceSettlements)
      .where(
        and(
          eq(vehicleBalanceSettlements.id, settlementId),
          eq(vehicleBalanceSettlements.vehicleId, vehicleId),
          eq(vehicleBalanceSettlements.organizationId, organizationId),
        ),
      )
      .returning();
    if (!row) throw new ApiException('NOT_FOUND', 'Settlement not found', HttpStatus.NOT_FOUND);
    await this.audit.record({
      action: 'vehicle.balance_settlement_removed',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { organizationId, throughDay: row.throughDay },
    });
  }
}

function toSettlement(row: typeof vehicleBalanceSettlements.$inferSelect): BalanceSettlement {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    throughDay: row.throughDay,
    note: row.note,
    createdAt: toNetworkIso(row.createdAt),
  };
}
