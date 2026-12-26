import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addDaysIso,
  SHARED_EXPENSE_WINDOW_DAYS,
  todayInVenezuela,
  VEHICLE_EXPENSES_LIMIT,
  type CreateVehicleExpenseRequest,
  type SharedExpenseRef,
  type VehicleExpense,
} from '@vtp/shared-types';
import { and, desc, eq, gte, inArray, notExists, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { driverExpenses } from '../driver-tools/driver-tools.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { looksLikeSameExpense } from './expense-match.js';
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

  /**
   * The newest `VEHICLE_EXPENSES_LIMIT` expenses of one vehicle of the organization, each with
   * the shared cost it covers or the ones it may be the same as (ADR-293).
   */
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
    if (rows.length === 0) return [];
    const oldest = rows.reduce(
      (min, r) => (r.expense.spentOn < min ? r.expense.spentOn : min),
      '9',
    );
    const coveredIds = rows.flatMap((r) =>
      r.expense.coversDriverExpenseId ? [r.expense.coversDriverExpenseId] : [],
    );
    const [covered, free] = await Promise.all([
      coveredIds.length
        ? this.sharedRefs(organizationId, vehicleId, inArray(driverExpenses.id, coveredIds), false)
        : Promise.resolve([] as SharedExpenseRef[]),
      this.sharedRefs(
        organizationId,
        vehicleId,
        gte(driverExpenses.spentOn, addDaysIso(oldest, -7)),
      ),
    ]);
    return rows.map((r) => {
      const covers = covered.find((c) => c.id === r.expense.coversDriverExpenseId) ?? null;
      return toExpense(
        r.expense,
        r.firstName,
        r.lastName,
        covers,
        covers ? [] : free.filter((f) => looksLikeSameExpense(r.expense, f)),
      );
    });
  }

  /**
   * Costs drivers shared on this vehicle's departures that no company cost covers yet, newest
   * first, from the last `SHARED_EXPENSE_WINDOW_DAYS` days: what the form asks about before
   * saving so the same money is not written twice.
   */
  shared(organizationId: string, vehicleId: string): Promise<SharedExpenseRef[]> {
    return this.requireVehicle(organizationId, vehicleId).then(() =>
      this.sharedRefs(
        organizationId,
        vehicleId,
        gte(driverExpenses.spentOn, addDaysIso(todayInVenezuela(), -SHARED_EXPENSE_WINDOW_DAYS)),
      ),
    );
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
    const covers = input.coversDriverExpenseId
      ? await this.requireLinkable(organizationId, vehicleId, input.coversDriverExpenseId)
      : null;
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
        coversDriverExpenseId: covers?.id ?? null,
      })
      .returning();
    await this.audit.record({
      action: 'vehicle.expense_created',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: {
        kind: input.kind,
        amount: row!.amount,
        currency: input.currency,
        ...(covers ? { coversDriverExpenseId: covers.id } : {}),
      },
    });
    return toExpense(row!, auth.user.firstName, auth.user.lastName, covers, []);
  }

  /**
   * Says that a company cost is the same money as a cost a driver shared (or, with `null`,
   * that it is not), so the profitability counts it once (ADR-293).
   */
  async link(
    organizationId: string,
    vehicleId: string,
    expenseId: string,
    driverExpenseId: string | null,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<VehicleExpense> {
    const [row] = await this.database.db
      .select({ expense: vehicleExpenses, firstName: users.firstName, lastName: users.lastName })
      .from(vehicleExpenses)
      .leftJoin(users, eq(users.id, vehicleExpenses.createdByUserId))
      .where(
        and(
          eq(vehicleExpenses.id, expenseId),
          eq(vehicleExpenses.vehicleId, vehicleId),
          eq(vehicleExpenses.organizationId, organizationId),
        ),
      );
    if (!row) throw notFound('Expense');
    const covers = driverExpenseId
      ? await this.requireLinkable(organizationId, vehicleId, driverExpenseId)
      : null;
    await this.database.db
      .update(vehicleExpenses)
      .set({ coversDriverExpenseId: covers?.id ?? null })
      .where(eq(vehicleExpenses.id, expenseId));
    await this.audit.record({
      action: covers ? 'vehicle.expense_linked' : 'vehicle.expense_unlinked',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { expenseId, ...(covers ? { coversDriverExpenseId: covers.id } : {}) },
    });
    return toExpense(
      { ...row.expense, coversDriverExpenseId: covers?.id ?? null },
      row.firstName,
      row.lastName,
      covers,
      [],
    );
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

  /**
   * A cost a driver shared on a departure of this vehicle (of this organization) that no company
   * cost covers yet; anything else cannot be linked.
   */
  private async requireLinkable(
    organizationId: string,
    vehicleId: string,
    driverExpenseId: string,
  ): Promise<SharedExpenseRef> {
    const [ref] = await this.sharedRefs(
      organizationId,
      vehicleId,
      eq(driverExpenses.id, driverExpenseId),
    );
    if (!ref)
      throw invalid(
        'That cost was not shared on a departure of this vehicle, or another cost already covers it',
      );
    return ref;
  }

  /**
   * Costs drivers shared on departures of the vehicle (shared, of this organization), matching
   * `filter`. With `unlinkedOnly` (default) it leaves out those a company cost already covers.
   */
  private async sharedRefs(
    organizationId: string,
    vehicleId: string,
    filter: ReturnType<typeof eq>,
    unlinkedOnly = true,
  ): Promise<SharedExpenseRef[]> {
    const rows = await this.database.db
      .select({
        id: driverExpenses.id,
        kind: driverExpenses.kind,
        amount: driverExpenses.amount,
        currency: driverExpenses.currency,
        spentOn: driverExpenses.spentOn,
        firstName: users.firstName,
        lastName: users.lastName,
        routeName: routes.name,
        departsAt: trips.departsAt,
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(users, eq(users.id, driverExpenses.userId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          eq(trips.organizationId, organizationId),
          eq(trips.vehicleId, vehicleId),
          filter,
          unlinkedOnly
            ? notExists(
                this.database.db
                  .select({ one: sql`1` })
                  .from(vehicleExpenses)
                  .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(driverExpenses.spentOn), desc(driverExpenses.createdAt))
      .limit(200);
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      amount: r.amount,
      currency: r.currency,
      spentOn: r.spentOn,
      driverName: [r.firstName, r.lastName].filter(Boolean).join(' ') || null,
      tripLabel: r.routeName,
      departsAt: r.departsAt.toISOString(),
    }));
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
  covers: SharedExpenseRef | null,
  possibleMatches: SharedExpenseRef[],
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
  covers,
  possibleMatches,
});
