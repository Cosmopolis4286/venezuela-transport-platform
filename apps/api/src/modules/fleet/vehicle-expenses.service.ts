import { HttpStatus, Injectable } from '@nestjs/common';
import {
  todayInVenezuela,
  VEHICLE_EXPENSES_LIMIT,
  type CreateVehicleExpenseRequest,
  type VehicleExpense,
} from '@vtp/shared-types';
import { and, desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { vehicles } from './fleet.schema.js';
import { vehicleExpenses, type VehicleExpenseRow } from './vehicle-expenses.schema.js';

const notFound = (what: string) =>
  new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

/** What the company spends on each of its vehicles (ADR-290). */
@Injectable()
export class VehicleExpensesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The newest `VEHICLE_EXPENSES_LIMIT` expenses of one vehicle of the organization. */
  async list(organizationId: string, vehicleId: string): Promise<VehicleExpense[]> {
    await this.requireVehicle(organizationId, vehicleId);
    const rows = await this.database.db
      .select({ expense: vehicleExpenses, firstName: users.firstName, lastName: users.lastName })
      .from(vehicleExpenses)
      .leftJoin(users, eq(users.id, vehicleExpenses.createdByUserId))
      .where(
        and(
          eq(vehicleExpenses.organizationId, organizationId),
          eq(vehicleExpenses.vehicleId, vehicleId),
        ),
      )
      .orderBy(desc(vehicleExpenses.spentOn), desc(vehicleExpenses.createdAt))
      .limit(VEHICLE_EXPENSES_LIMIT);
    return rows.map((r) => toExpense(r.expense, r.firstName, r.lastName));
  }

  async create(
    organizationId: string,
    vehicleId: string,
    input: CreateVehicleExpenseRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<VehicleExpense> {
    await this.requireVehicle(organizationId, vehicleId);
    if (input.spentOn > todayInVenezuela())
      throw invalid('The expense date cannot be in the future');
    if (Number(input.amount) <= 0) throw invalid('The amount must be greater than zero');
    const [row] = await this.database.db
      .insert(vehicleExpenses)
      .values({
        organizationId,
        vehicleId,
        kind: input.kind,
        amount: Number(input.amount).toFixed(2),
        currency: input.currency,
        spentOn: input.spentOn,
        note: input.note?.trim() || null,
        createdByUserId: auth.user.id,
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.expense_created',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { kind: input.kind, amount: row!.amount, currency: input.currency },
    });
    return toExpense(row!, auth.user.firstName, auth.user.lastName);
  }

  async remove(
    organizationId: string,
    vehicleId: string,
    expenseId: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .delete(vehicleExpenses)
      .where(
        and(
          eq(vehicleExpenses.id, expenseId),
          eq(vehicleExpenses.vehicleId, vehicleId),
          eq(vehicleExpenses.organizationId, organizationId),
        ),
      )
      .returning();
    if (!row) throw notFound('Expense');
    await this.audit.record({
      action: 'vehicle.expense_deleted',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { kind: row.kind, amount: row.amount, currency: row.currency },
    });
  }

  private async requireVehicle(organizationId: string, vehicleId: string): Promise<void> {
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!vehicle) throw notFound('Vehicle');
  }
}

const toExpense = (
  row: VehicleExpenseRow,
  firstName: string | null,
  lastName: string | null,
): VehicleExpense => ({
  id: row.id,
  vehicleId: row.vehicleId,
  kind: row.kind,
  amount: row.amount,
  currency: row.currency,
  spentOn: row.spentOn,
  note: row.note,
  createdByName: [firstName, lastName].filter(Boolean).join(' ') || null,
  createdAt: row.createdAt.toISOString(),
});
