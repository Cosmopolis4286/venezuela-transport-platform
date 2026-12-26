import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  addDaysIso,
  EXPENSE_MATCH_DAYS,
  MIN_COVER_NOTE_LENGTH,
  ORGANIZATION_ROLES,
  rolesWith,
  SHARED_EXPENSE_WINDOW_DAYS,
  todayInVenezuela,
  VEHICLE_EXPENSES_LIMIT,
  type ApiErrorReason,
  type CreateVehicleExpenseRequest,
  type SharedExpenseRef,
  type VehicleExpense,
} from '@vtp/shared-types';
import { and, desc, eq, gte, inArray, isNull, lte, notExists, sql, type SQL } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { trips } from '../bookings/bookings.schema.js';
import { driverExpenses } from '../driver-tools/driver-tools.schema.js';
import { users } from '../identity/identity.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships } from '../organizations/organizations.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { coverNeedsNote, isIdenticalExpense, looksLikeSameExpense } from './expense-match.js';
import { vehicles } from './fleet.schema.js';
import { vehicleExpenses, type VehicleExpenseRow } from './vehicle-expenses.schema.js';

const notFound = (what: string) =>
  new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
const invalid = (message: string, reason?: ApiErrorReason) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST, reason);

/** What the company spends on each of its vehicles (ADR-290). */
@Injectable()
export class VehicleExpensesService {
  private readonly logger = new Logger(VehicleExpensesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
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
        covers || r.expense.duplicateReviewedAt
          ? []
          : free.filter((f) => looksLikeSameExpense(r.expense, f)),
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
    const amount = Number(input.amount).toFixed(2);
    let covers: SharedExpenseRef | null = null;
    let auto = false;
    if (input.coversDriverExpenseId) {
      covers = await this.requireLinkable(organizationId, vehicleId, input.coversDriverExpenseId);
    } else if (input.coversDriverExpenseId === undefined && !input.notDuplicate) {
      // Nobody said anything: a single identical shared cost is the same money (ADR-294).
      const identical = await this.sharedRefs(
        organizationId,
        vehicleId,
        and(
          eq(driverExpenses.kind, input.kind),
          eq(driverExpenses.currency, input.currency),
          eq(driverExpenses.amount, amount),
          eq(driverExpenses.spentOn, input.spentOn),
        )!,
      );
      if (identical.length === 1) {
        covers = identical[0]!;
        auto = true;
      }
    }
    const coverNote = covers
      ? this.coverNote(
          { kind: input.kind, currency: input.currency, amount },
          covers,
          input.coverNote,
        )
      : null;
    const [row] = await this.database.db
      .insert(vehicleExpenses)
      .values({
        organizationId,
        vehicleId,
        kind: input.kind,
        amount,
        currency: input.currency,
        spentOn: input.spentOn,
        note: input.note?.trim() || null,
        createdByUserId: auth.user.id,
        coversDriverExpenseId: covers?.id ?? null,
        coverNote,
        coverAuto: auto,
        duplicateReviewedAt: input.notDuplicate && !covers ? new Date() : null,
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
        ...(covers ? { coversDriverExpenseId: covers.id, linkedAutomatically: auto } : {}),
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
    options: { coverNote?: string; notDuplicate?: boolean },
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
    const coverNote = covers ? this.coverNote(row.expense, covers, options.coverNote) : null;
    // Taking away a link the system made, or saying it is not a duplicate, ends the suggestions.
    const reviewed = !covers && (options.notDuplicate || row.expense.coverAuto);
    const [updated] = await this.database.db
      .update(vehicleExpenses)
      .set({
        coversDriverExpenseId: covers?.id ?? null,
        coverNote,
        coverAuto: false,
        ...(covers
          ? { duplicateReviewedAt: null }
          : reviewed
            ? { duplicateReviewedAt: new Date() }
            : {}),
      })
      .where(eq(vehicleExpenses.id, expenseId))
      .returning();
    await this.audit.record({
      action: covers ? 'vehicle.expense_linked' : 'vehicle.expense_unlinked',
      actorUserId: auth.user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ip: meta.ip,
      metadata: { expenseId, ...(covers ? { coversDriverExpenseId: covers.id } : {}) },
    });
    return toExpense(updated!, row.firstName, row.lastName, covers, []);
  }

  /**
   * A driver shared a cost on a departure of one of the organization's vehicles (ADR-294): if the
   * company wrote a similar one for that vehicle, tell who runs the money; if there is exactly one
   * identical, link them first. Never fails the driver's request.
   */
  async afterShared(driverExpenseId: string): Promise<void> {
    try {
      await this.reconcileShared(driverExpenseId);
    } catch (error) {
      this.logger.error(`Could not reconcile a shared cost: ${(error as Error).message}`);
    }
  }

  private async reconcileShared(driverExpenseId: string): Promise<void> {
    const db = this.database.db;
    const [shared] = await db
      .select({
        id: driverExpenses.id,
        kind: driverExpenses.kind,
        amount: driverExpenses.amount,
        currency: driverExpenses.currency,
        spentOn: driverExpenses.spentOn,
        organizationId: trips.organizationId,
        vehicleId: trips.vehicleId,
        plate: vehicles.plate,
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .innerJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .where(
        and(
          eq(driverExpenses.id, driverExpenseId),
          eq(driverExpenses.sharedWithOrganization, true),
          notExists(
            db
              .select({ one: sql`1` })
              .from(vehicleExpenses)
              .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
          ),
        ),
      );
    if (!shared?.vehicleId) return;
    const candidates = await db
      .select()
      .from(vehicleExpenses)
      .where(
        and(
          eq(vehicleExpenses.organizationId, shared.organizationId),
          eq(vehicleExpenses.vehicleId, shared.vehicleId),
          isNull(vehicleExpenses.coversDriverExpenseId),
          isNull(vehicleExpenses.duplicateReviewedAt),
          gte(vehicleExpenses.spentOn, addDaysIso(shared.spentOn, -EXPENSE_MATCH_DAYS)),
          lte(vehicleExpenses.spentOn, addDaysIso(shared.spentOn, EXPENSE_MATCH_DAYS)),
        ),
      );
    const alike = candidates.filter((c) => looksLikeSameExpense(c, shared));
    if (alike.length === 0) return;
    const identical = alike.filter((c) => isIdenticalExpense(c, shared));
    let linked = false;
    if (identical.length === 1) {
      try {
        const [done] = await db
          .update(vehicleExpenses)
          .set({ coversDriverExpenseId: shared.id, coverAuto: true, coverNote: null })
          .where(
            and(
              eq(vehicleExpenses.id, identical[0]!.id),
              isNull(vehicleExpenses.coversDriverExpenseId),
            ),
          )
          .returning({ id: vehicleExpenses.id });
        linked = Boolean(done);
        if (done)
          await this.audit.record({
            action: 'vehicle.expense_linked',
            actorUserId: null,
            targetType: 'vehicle',
            targetId: shared.vehicleId,
            metadata: { expenseId: done.id, coversDriverExpenseId: shared.id, automatic: true },
          });
      } catch {
        // Another instance linked the same cost first: say it is a possible duplicate instead.
      }
    }
    this.notifications.send({
      kind: 'expense_duplicate',
      userIds: await this.managerIds(shared.organizationId),
      app: 'transport',
      text: (m) => m.expenseDuplicateFound(shared.plate, linked),
      reference: { key: 'organizationId', id: shared.organizationId },
    });
  }

  /** Whoever handles the organization's money: the owner and the roles with `finance.manage`. */
  async managerIds(organizationId: string): Promise<string[]> {
    const managers = [...new Set(['owner' as const, ...rolesWith('finance.manage')])].filter(
      (role) => (ORGANIZATION_ROLES as readonly string[]).includes(role),
    );
    const rows = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(eq(memberships.organizationId, organizationId), inArray(memberships.role, managers)),
      );
    return rows.map((r) => r.userId);
  }

  /**
   * The note that explains a link whose amount or kind differs (ADR-294): required then, empty
   * allowed (and not stored) when they are the same. The currency must always be the same.
   */
  private coverNote(
    cost: {
      kind: SharedExpenseRef['kind'];
      currency: SharedExpenseRef['currency'];
      amount: string;
    },
    covers: SharedExpenseRef,
    note: string | undefined,
  ): string | null {
    if (cost.currency !== covers.currency)
      throw invalid(
        'Both costs must be in the same currency to link them',
        'EXPENSE_COVER_CURRENCY',
      );
    const text = note?.trim() ?? '';
    if (coverNeedsNote(cost, covers) && text.length < MIN_COVER_NOTE_LENGTH)
      throw invalid(
        'The amount or the kind differs from the driver’s cost: write why',
        'EXPENSE_COVER_NOTE_REQUIRED',
      );
    return text || null;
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
        'EXPENSE_COVER_UNAVAILABLE',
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
    filter: SQL,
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
  coverNote: row.coverNote,
  coverDifference: covers ? differenceOf(row.amount, covers.amount) : null,
  coverAuto: row.coverAuto,
  duplicateReviewed: row.duplicateReviewedAt !== null,
});

/** Company amount minus the shared one, signed with two decimals; null when equal. */
function differenceOf(company: string, shared: string): string | null {
  const diff = (Number(company) - Number(shared)).toFixed(2);
  return Number(diff) === 0 ? null : diff;
}
