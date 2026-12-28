import { HttpStatus, Injectable } from '@nestjs/common';
import type { Currency, SetSplitRuleRequest, SplitRule } from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { vehicles } from './fleet.schema.js';
import { vehicleSplitRules } from './vehicle-split.schema.js';

/** The rule that shares a vehicle's net between its owner and its driver (ADR-327). */
@Injectable()
export class VehicleSplitService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** Null when the vehicle has no rule. */
  async get(organizationId: string, vehicleId: string): Promise<SplitRule | null> {
    await this.assertVehicle(organizationId, vehicleId);
    const [row] = await this.database.db
      .select()
      .from(vehicleSplitRules)
      .where(eq(vehicleSplitRules.vehicleId, vehicleId));
    return row ? toRule(row) : null;
  }

  async set(
    organizationId: string,
    vehicleId: string,
    input: SetSplitRuleRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<SplitRule> {
    await this.assertVehicle(organizationId, vehicleId);
    const values =
      input.mode === 'percent'
        ? {
            mode: 'percent' as const,
            ownerPercent: Number(input.ownerPercent).toFixed(2),
            quotaAmount: null,
            quotaCurrency: null,
          }
        : {
            mode: 'quota' as const,
            ownerPercent: null,
            quotaAmount: Number(input.quotaAmount).toFixed(2),
            quotaCurrency: input.quotaCurrency,
          };
    const [row] = await this.database.db
      .insert(vehicleSplitRules)
      .values({ vehicleId, organizationId, ...values, updatedByUserId: auth.user.id })
      .onConflictDoUpdate({
        target: vehicleSplitRules.vehicleId,
        set: { ...values, updatedByUserId: auth.user.id, updatedAt: new Date() },
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.split_rule_set',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { organizationId, ...values },
    });
    return toRule(row!);
  }

  async remove(
    organizationId: string,
    vehicleId: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    await this.assertVehicle(organizationId, vehicleId);
    const removed = await this.database.db
      .delete(vehicleSplitRules)
      .where(eq(vehicleSplitRules.vehicleId, vehicleId))
      .returning({ id: vehicleSplitRules.vehicleId });
    if (removed.length === 0) return;
    await this.audit.record({
      action: 'vehicle.split_rule_removed',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { organizationId },
    });
  }

  private async assertVehicle(organizationId: string, vehicleId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!row) throw new ApiException('NOT_FOUND', 'Vehicle not found', HttpStatus.NOT_FOUND);
  }
}

export function toRule(row: typeof vehicleSplitRules.$inferSelect): SplitRule {
  return {
    mode: row.mode,
    ownerPercent: row.ownerPercent,
    quotaAmount: row.quotaAmount,
    quotaCurrency: row.quotaCurrency as Currency | null,
  };
}
