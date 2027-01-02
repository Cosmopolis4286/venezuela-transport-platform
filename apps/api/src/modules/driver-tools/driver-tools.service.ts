import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  addAmounts,
  addDaysIso,
  CURRENCIES,
  EXPENSE_TRIP_WINDOW_DAYS,
  longDate,
  MAINTENANCE_DEFAULTS,
  MAINTENANCE_KIND_LABELS,
  MAINTENANCE_NOTICE_DAYS,
  maintenanceStatus,
  negateAmount,
  NETWORK_TIME_ZONE,
  todayInVenezuela,
  type CreateExpenseRequest,
  type CreateMaintenanceRequest,
  type CreateOwnRideRequest,
  type Currency,
  type DriverExpense,
  type ExpenseTrip,
  type MaintenanceDoneRequest,
  type UpdateMaintenanceRequest,
  type MaintenanceItem,
  type MaintenanceOverview,
  type OwnRide,
  type OwnRideMethod,
  type ProfitFigures,
  type ProfitSummary,
} from '@vtp/shared-types';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type AnyColumn,
} from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { cashSales } from '../cash-sales/cash-sales.schema.js';
import { VehicleExpensesService } from '../fleet/vehicle-expenses.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { reportRange } from '../reports/reports.service.js';
import { settlementEntries } from '../settlements/settlements.schema.js';
import { routes } from '../network/network.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import {
  driverExpenses,
  driverOdometers,
  driverOwnRides,
  maintenanceItems,
  type MaintenanceRow,
} from './driver-tools.schema.js';

const SWEEP_EVERY_MS = 60 * 60_000;
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = (what: string) =>
  new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);

const sumOf = (rows: Map<Currency, string>, currency: Currency, amount: string) =>
  rows.set(currency, addAmounts(rows.get(currency) ?? '0.00', amount));

/**
 * Drivers' own tools (ADR-075): expenses and what is left after them, and maintenance reminders.
 * Everything is scoped to the signed-in driver; nothing here touches the settlement ledger.
 */
@Injectable()
export class DriverToolsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DriverToolsService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly notifications: NotificationsService,
    private readonly vehicleExpenses: VehicleExpensesService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.sweep().catch((error: unknown) =>
        this.logger.error(`Maintenance sweep failed: ${(error as Error).message}`),
      );
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  // --- Expenses and profit ----------------------------------------------------------------

  async addExpense(userId: string, input: CreateExpenseRequest): Promise<DriverExpense> {
    const today = todayInVenezuela();
    const spentOn = input.spentOn ?? today;
    if (spentOn > today) throw invalid('The expense date cannot be in the future');
    if (Number(input.amount) <= 0) throw invalid('The amount must be greater than zero');
    if (input.shareWithOrganization && !input.tripId) {
      throw invalid('Choose the departure before sharing the cost with the organization');
    }
    if (input.tripId) await this.requireOwnTrip(userId, input.tripId);
    const [row] = await this.database.db
      .insert(driverExpenses)
      .values({
        userId,
        kind: input.kind,
        amount: Number(input.amount).toFixed(2),
        currency: input.currency,
        spentOn,
        note: input.note?.trim() || null,
        tripId: input.tripId ?? null,
        sharedWithOrganization: Boolean(input.shareWithOrganization),
      })
      .returning();
    // Shared on creation: the company may have written the same cost already (ADR-336).
    if (row!.sharedWithOrganization) await this.vehicleExpenses.afterShared(row!.id);
    return (await this.expenseById(userId, row!.id))!;
  }

  /** Show or hide an expense from the organization of its departure (ADR-199). */
  async setSharing(userId: string, expenseId: string, shared: boolean): Promise<DriverExpense> {
    const current = await this.expenseById(userId, expenseId);
    if (!current) throw notFound('Expense');
    if (shared && !current.trip) {
      throw invalid('Choose the departure before sharing the cost with the organization');
    }
    await this.database.db
      .update(driverExpenses)
      .set({ sharedWithOrganization: shared })
      .where(and(eq(driverExpenses.id, expenseId), eq(driverExpenses.userId, userId)));
    if (shared && !current.sharedWithOrganization)
      await this.vehicleExpenses.afterShared(expenseId);
    return (await this.expenseById(userId, expenseId))!;
  }

  /** Recent departures assigned to the driver, to attach a cost to (ADR-199). */
  async expenseTrips(userId: string): Promise<ExpenseTrip[]> {
    const today = todayInVenezuela();
    const rows = await this.database.db
      .select({ id: trips.id, label: routes.name, departsAt: trips.departsAt })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(trips.driverUserId, userId),
          ne(trips.status, 'cancelled'),
          gte(trips.serviceDate, addDaysIso(today, -EXPENSE_TRIP_WINDOW_DAYS)),
          lte(trips.serviceDate, addDaysIso(today, 1)),
        ),
      )
      .orderBy(desc(trips.departsAt))
      .limit(40);
    return rows.map((r) => ({ id: r.id, label: r.label, departsAt: r.departsAt.toISOString() }));
  }

  /** A departure assigned to this driver, or a validation error (nobody else's trip, ever). */
  private async requireOwnTrip(userId: string, tripId: string): Promise<void> {
    const [trip] = await this.database.db
      .select({ driverUserId: trips.driverUserId })
      .from(trips)
      .where(eq(trips.id, tripId));
    if (!trip || trip.driverUserId !== userId) {
      throw invalid('That departure is not assigned to you');
    }
  }

  private async expenseById(userId: string, expenseId: string): Promise<DriverExpense | null> {
    const [row] = await this.database.db
      .select(expenseColumns)
      .from(driverExpenses)
      .leftJoin(trips, eq(trips.id, driverExpenses.tripId))
      .leftJoin(routes, eq(routes.id, trips.routeId))
      .where(and(eq(driverExpenses.id, expenseId), eq(driverExpenses.userId, userId)));
    return row ? toExpense(row) : null;
  }

  /**
   * A ride or sale the driver did outside the platform (ADR-198). Private: it only feeds their own
   * profit. The same `clientId` sent again (no signal, a lost answer) returns the first one.
   */
  async addOwnRide(userId: string, input: CreateOwnRideRequest): Promise<OwnRide> {
    const today = todayInVenezuela();
    const occurredOn = input.occurredOn ?? today;
    if (occurredOn > today) throw invalid('The date cannot be in the future');
    if (Number(input.amount) <= 0) throw invalid('The amount must be greater than zero');
    const [created] = await this.database.db
      .insert(driverOwnRides)
      .values({
        userId,
        clientId: input.clientId,
        mode: input.mode,
        amount: Number(input.amount).toFixed(2),
        currency: input.currency,
        passengers: input.passengers ?? 1,
        paymentMethod: input.paymentMethod,
        occurredOn,
        note: input.note?.trim() || null,
      })
      .onConflictDoNothing({ target: [driverOwnRides.userId, driverOwnRides.clientId] })
      .returning();
    if (created) return toOwnRide(created);
    const [again] = await this.database.db
      .select()
      .from(driverOwnRides)
      .where(and(eq(driverOwnRides.userId, userId), eq(driverOwnRides.clientId, input.clientId)));
    return toOwnRide(again!);
  }

  /** Voided, not deleted: the same `clientId` arriving later does not bring it back. */
  async voidOwnRide(userId: string, rideId: string): Promise<void> {
    const [row] = await this.database.db
      .update(driverOwnRides)
      .set({ voidedAt: new Date() })
      .where(
        and(
          eq(driverOwnRides.id, rideId),
          eq(driverOwnRides.userId, userId),
          isNull(driverOwnRides.voidedAt),
        ),
      )
      .returning({ id: driverOwnRides.id });
    if (!row) throw notFound('Ride');
  }

  async deleteExpense(userId: string, expenseId: string): Promise<void> {
    const deleted = await this.database.db
      .delete(driverExpenses)
      .where(and(eq(driverExpenses.id, expenseId), eq(driverExpenses.userId, userId)))
      .returning({ id: driverExpenses.id });
    if (!deleted.length) throw notFound('Expense');
  }

  /** Earned (app and cash) minus expenses, by currency, for a range of Venezuelan days. */
  async profit(userId: string, from?: string, to?: string): Promise<ProfitSummary> {
    const range = reportRange(from, to);
    const db = this.database.db;
    const earned = new Map<Currency, string>();
    const cash = new Map<Currency, string>();
    const spent = new Map<Currency, string>();
    // Income and expenses by day and currency, for the chart (Venezuelan calendar days).
    const daily = new Map<
      string,
      { date: string; currency: Currency; income: string; expenses: string }
    >();
    const addDay = (
      date: string,
      currency: Currency,
      field: 'income' | 'expenses',
      amount: string,
    ) => {
      const key = `${date}:${currency}`;
      const row = daily.get(key) ?? { date, currency, income: '0.00', expenses: '0.00' };
      row[field] = addAmounts(row[field], amount);
      daily.set(key, row);
    };
    const zone = sql.raw(`'${NETWORK_TIME_ZONE}'`);
    const dayOf = (column: AnyColumn) =>
      sql<string>`to_char(${column} at time zone ${zone}, 'YYYY-MM-DD')`;

    // What the app paid this driver: trips they drove (or validated, on open tickets) …
    const driver = sql<
      string | null
    >`coalesce(${bookings.boardingDriverUserId}, ${trips.driverUserId})`;
    const inRange = and(
      eq(settlementEntries.payee, 'driver'),
      gte(settlementEntries.createdAt, range.start),
      lt(settlementEntries.createdAt, range.end),
    );
    const tripDay = dayOf(settlementEntries.createdAt);
    const trip = await db
      .select({
        day: tripDay,
        currency: settlementEntries.currency,
        amount: sql<string>`coalesce(sum(${settlementEntries.earned}), 0)::numeric(14, 2)::text`,
      })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(and(inRange, sql`${driver} = ${userId}`))
      .groupBy(tripDay, settlementEntries.currency);
    // … and rides they completed.
    const rides = await db
      .select({
        day: tripDay,
        currency: settlementEntries.currency,
        amount: sql<string>`coalesce(sum(${settlementEntries.earned}), 0)::numeric(14, 2)::text`,
      })
      .from(settlementEntries)
      .innerJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(and(inRange, eq(taxiRides.driverUserId, userId)))
      .groupBy(tripDay, settlementEntries.currency);
    for (const row of [...trip, ...rides]) {
      sumOf(earned, row.currency, row.amount);
      addDay(row.day, row.currency, 'income', row.amount);
    }
    // Rides asked for through the platform and paid to them in cash: the fare is theirs too
    // (their commission is already in `rides`, negative), ADR-194.
    const rideDay = dayOf(taxiRides.completedAt);
    const cashRides = await db
      .select({
        day: rideDay,
        currency: sql<Currency>`${taxiRides.fareCurrency}`,
        amount: sql<string>`coalesce(sum(${taxiRides.fareAmount}), 0)::numeric(14, 2)::text`,
      })
      .from(taxiRides)
      .where(
        and(
          eq(taxiRides.driverUserId, userId),
          eq(taxiRides.status, 'completed'),
          isNull(taxiRides.tripPackId),
          isNotNull(taxiRides.fareAmount),
          gte(taxiRides.completedAt, range.start),
          lt(taxiRides.completedAt, range.end),
        ),
      )
      .groupBy(rideDay, taxiRides.fareCurrency);
    for (const row of cashRides) {
      sumOf(earned, row.currency, row.amount);
      addDay(row.day, row.currency, 'income', row.amount);
    }

    const cashRows = await db
      .select({
        day: sql<string>`${cashSales.serviceDate}::text`,
        currency: cashSales.currency,
        amount: sql<string>`coalesce(sum(${cashSales.amount}), 0)::numeric(14, 2)::text`,
      })
      .from(cashSales)
      .where(
        and(
          eq(cashSales.driverUserId, userId),
          isNull(cashSales.voidedAt),
          gte(cashSales.serviceDate, range.from),
          lte(cashSales.serviceDate, range.to),
        ),
      )
      .groupBy(cashSales.serviceDate, cashSales.currency);
    for (const row of cashRows) {
      sumOf(cash, row.currency, row.amount);
      addDay(row.day, row.currency, 'income', row.amount);
    }

    // Rides and sales done outside the platform, any payment method (ADR-198).
    const ownRows = await db
      .select()
      .from(driverOwnRides)
      .where(
        and(
          eq(driverOwnRides.userId, userId),
          isNull(driverOwnRides.voidedAt),
          gte(driverOwnRides.occurredOn, range.from),
          lte(driverOwnRides.occurredOn, range.to),
        ),
      )
      .orderBy(desc(driverOwnRides.occurredOn), desc(driverOwnRides.createdAt));
    const own = new Map<Currency, string>();
    const ownMethods = new Map<
      string,
      { method: OwnRideMethod; currency: Currency; count: number; amount: string }
    >();
    for (const row of ownRows) {
      sumOf(own, row.currency, row.amount);
      addDay(row.occurredOn, row.currency, 'income', row.amount);
      const key = `${row.paymentMethod}:${row.currency}`;
      const current = ownMethods.get(key);
      ownMethods.set(key, {
        method: row.paymentMethod,
        currency: row.currency,
        count: (current?.count ?? 0) + 1,
        amount: addAmounts(current?.amount ?? '0.00', row.amount),
      });
    }

    const expenseRows = await db
      .select(expenseColumns)
      .from(driverExpenses)
      .leftJoin(trips, eq(trips.id, driverExpenses.tripId))
      .leftJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(driverExpenses.userId, userId),
          gte(driverExpenses.spentOn, range.from),
          lte(driverExpenses.spentOn, range.to),
        ),
      )
      .orderBy(desc(driverExpenses.spentOn), desc(driverExpenses.createdAt));
    const byKind = new Map<
      string,
      { kind: DriverExpense['kind']; currency: Currency; amount: string }
    >();
    for (const row of expenseRows) {
      sumOf(spent, row.currency, row.amount);
      addDay(row.spentOn, row.currency, 'expenses', row.amount);
      const key = `${row.kind}:${row.currency}`;
      const current = byKind.get(key);
      byKind.set(key, {
        kind: row.kind,
        currency: row.currency,
        amount: addAmounts(current?.amount ?? '0.00', row.amount),
      });
    }

    const byCurrency: ProfitFigures[] = CURRENCIES.flatMap((currency) => {
      if (
        !earned.has(currency) &&
        !cash.has(currency) &&
        !own.has(currency) &&
        !spent.has(currency)
      ) {
        return [];
      }
      const appEarned = earned.get(currency) ?? '0.00';
      const cashTotal = cash.get(currency) ?? '0.00';
      const ownTotal = own.get(currency) ?? '0.00';
      const expenses = spent.get(currency) ?? '0.00';
      return [
        {
          currency,
          appEarned,
          cash: cashTotal,
          own: ownTotal,
          expenses,
          net: addAmounts(appEarned, cashTotal, ownTotal, negateAmount(expenses)),
        },
      ];
    });
    return {
      from: range.from,
      to: range.to,
      byCurrency,
      byDay: [...daily.values()].sort(
        (a, b) => a.date.localeCompare(b.date) || a.currency.localeCompare(b.currency),
      ),
      ownByMethod: [...ownMethods.values()].sort(
        (a, b) => a.method.localeCompare(b.method) || a.currency.localeCompare(b.currency),
      ),
      ownRides: ownRows.map(toOwnRide),
      expensesByKind: [...byKind.values()].sort(
        (a, b) => a.kind.localeCompare(b.kind) || a.currency.localeCompare(b.currency),
      ),
      expenses: expenseRows.map(toExpense),
    };
  }

  // --- Maintenance ---------------------------------------------------------------------------

  async maintenance(userId: string): Promise<MaintenanceOverview> {
    const odometerKm = await this.odometer(userId);
    const rows = await this.database.db
      .select()
      .from(maintenanceItems)
      .where(eq(maintenanceItems.userId, userId))
      .orderBy(asc(maintenanceItems.createdAt));
    const today = todayInVenezuela();
    const items = rows
      .map((row) => toItem(row, today, odometerKm))
      // The most urgent first: overdue, then soon, then the rest.
      .sort((a, b) => rank(a) - rank(b) || (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9));
    return { odometerKm, items };
  }

  async addMaintenance(userId: string, input: CreateMaintenanceRequest): Promise<MaintenanceItem> {
    const defaults = MAINTENANCE_DEFAULTS[input.kind];
    const everyDays = input.everyDays ?? (input.everyKm ? null : defaults.everyDays);
    const everyKm = input.everyKm ?? (input.everyDays ? null : defaults.everyKm);
    if (!everyDays && !everyKm) throw invalid('Say every how many days or kilometres');
    const name =
      input.name?.trim() || (input.kind === 'other' ? '' : MAINTENANCE_KIND_LABELS[input.kind]);
    if (!name) throw invalid('Give the reminder a name');
    const today = todayInVenezuela();
    const lastDoneOn = input.lastDoneOn ?? today;
    if (lastDoneOn > today) throw invalid('The date cannot be in the future');
    const odometerKm = await this.odometer(userId);
    const [row] = await this.database.db
      .insert(maintenanceItems)
      .values({
        userId,
        kind: input.kind,
        name,
        everyDays: everyDays ?? null,
        everyKm: everyKm ?? null,
        lastDoneOn,
        // Without a reading of its own, today's odometer is the best guess for "just done".
        lastDoneKm: input.lastDoneKm ?? (lastDoneOn === today ? odometerKm : null),
      })
      .returning();
    return toItem(row!, today, odometerKm);
  }

  /** Changes how often a reminder comes (the date and kilometres of the last time stay). */
  async updateMaintenance(
    userId: string,
    itemId: string,
    input: UpdateMaintenanceRequest,
  ): Promise<MaintenanceItem> {
    const [current] = await this.database.db
      .select()
      .from(maintenanceItems)
      .where(and(eq(maintenanceItems.id, itemId), eq(maintenanceItems.userId, userId)));
    if (!current) throw notFound('Reminder');
    const everyDays = input.everyDays === undefined ? current.everyDays : input.everyDays;
    const everyKm = input.everyKm === undefined ? current.everyKm : input.everyKm;
    if (!everyDays && !everyKm) throw invalid('Say every how many days or kilometres');
    const [row] = await this.database.db
      .update(maintenanceItems)
      // A new interval is a new due date: the reminder may go out again.
      .set({ everyDays, everyKm, noticeKey: null })
      .where(and(eq(maintenanceItems.id, itemId), eq(maintenanceItems.userId, userId)))
      .returning();
    return toItem(row!, todayInVenezuela(), await this.odometer(userId));
  }

  async markDone(
    userId: string,
    itemId: string,
    input: MaintenanceDoneRequest,
  ): Promise<MaintenanceItem> {
    const today = todayInVenezuela();
    const doneOn = input.doneOn ?? today;
    if (doneOn > today) throw invalid('The date cannot be in the future');
    if (input.km !== undefined) await this.setOdometer(userId, input.km);
    const odometerKm = await this.odometer(userId);
    const [row] = await this.database.db
      .update(maintenanceItems)
      .set({
        lastDoneOn: doneOn,
        lastDoneKm: input.km ?? (doneOn === today ? odometerKm : null),
        noticeKey: null,
      })
      .where(and(eq(maintenanceItems.id, itemId), eq(maintenanceItems.userId, userId)))
      .returning();
    if (!row) throw notFound('Reminder');
    return toItem(row, today, odometerKm);
  }

  async deleteMaintenance(userId: string, itemId: string): Promise<void> {
    const deleted = await this.database.db
      .delete(maintenanceItems)
      .where(and(eq(maintenanceItems.id, itemId), eq(maintenanceItems.userId, userId)))
      .returning({ id: maintenanceItems.id });
    if (!deleted.length) throw notFound('Reminder');
  }

  async odometer(userId: string): Promise<number | null> {
    const [row] = await this.database.db
      .select({ km: driverOdometers.km })
      .from(driverOdometers)
      .where(eq(driverOdometers.userId, userId));
    return row?.km ?? null;
  }

  async setOdometer(userId: string, km: number): Promise<MaintenanceOverview> {
    await this.database.db
      .insert(driverOdometers)
      .values({ userId, km })
      .onConflictDoUpdate({ target: driverOdometers.userId, set: { km, updatedAt: new Date() } });
    return this.maintenance(userId);
  }

  /**
   * Reminds each driver of the items that are soon due or overdue, once per stage and due date
   * (`noticeKey`, claimed with an UPDATE so several API instances send one). Returns how many.
   */
  async sweep(now = new Date()): Promise<number> {
    const today = todayInVenezuela(now);
    const rows = await this.database.db
      .select({ item: maintenanceItems, km: driverOdometers.km })
      .from(maintenanceItems)
      .leftJoin(driverOdometers, eq(driverOdometers.userId, maintenanceItems.userId));
    let reminded = 0;
    for (const { item, km } of rows) {
      const status = toItem(item, today, km);
      if (status.status === 'ok') continue;
      const key = `${status.status}:${status.dueOn ?? ''}:${status.dueKm ?? ''}`;
      const claimed = await this.database.db
        .update(maintenanceItems)
        .set({ noticeKey: key })
        .where(
          and(
            eq(maintenanceItems.id, item.id),
            or(isNull(maintenanceItems.noticeKey), ne(maintenanceItems.noticeKey, key)),
          ),
        )
        .returning({ id: maintenanceItems.id });
      if (!claimed.length) continue;
      const overdue = status.status === 'overdue';
      this.notifications.send({
        kind: 'maintenance_due',
        userIds: [item.userId],
        app: 'transport',
        email: false,
        text: (m, locale) => m.maintenanceDue(item.name, overdue, whenText(status, locale)),
      });
      reminded += 1;
    }
    return reminded;
  }
}

/** What made the item due: its date, or else its kilometres. */
function whenText(item: MaintenanceItem, locale: Parameters<typeof longDate>[1]): string {
  const byDate = item.daysLeft !== null && item.daysLeft <= MAINTENANCE_NOTICE_DAYS;
  if (byDate && item.dueOn) return longDate(item.dueOn, locale);
  if (item.dueKm !== null) return `${item.dueKm.toLocaleString(locale)} km`;
  return item.dueOn ? longDate(item.dueOn, locale) : '';
}

const rank = (item: MaintenanceItem) =>
  item.status === 'overdue' ? 0 : item.status === 'soon' ? 1 : 2;

const expenseColumns = {
  id: driverExpenses.id,
  kind: driverExpenses.kind,
  amount: driverExpenses.amount,
  currency: driverExpenses.currency,
  spentOn: driverExpenses.spentOn,
  note: driverExpenses.note,
  sharedWithOrganization: driverExpenses.sharedWithOrganization,
  tripId: trips.id,
  routeName: routes.name,
  departsAt: trips.departsAt,
};

function toExpense(row: {
  id: string;
  kind: DriverExpense['kind'];
  amount: string;
  currency: Currency;
  spentOn: string;
  note: string | null;
  sharedWithOrganization: boolean;
  tripId: string | null;
  routeName: string | null;
  departsAt: Date | null;
}): DriverExpense {
  return {
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    currency: row.currency,
    spentOn: row.spentOn,
    note: row.note,
    trip:
      row.tripId && row.routeName && row.departsAt
        ? { id: row.tripId, label: row.routeName, departsAt: row.departsAt.toISOString() }
        : null,
    sharedWithOrganization: row.sharedWithOrganization,
  };
}

function toItem(row: MaintenanceRow, today: string, odometerKm: number | null): MaintenanceItem {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    everyDays: row.everyDays,
    everyKm: row.everyKm,
    lastDoneOn: row.lastDoneOn,
    lastDoneKm: row.lastDoneKm,
    ...maintenanceStatus(row, today, odometerKm),
  };
}

function toOwnRide(row: typeof driverOwnRides.$inferSelect): OwnRide {
  return {
    id: row.id,
    mode: row.mode,
    amount: row.amount,
    currency: row.currency,
    passengers: row.passengers,
    paymentMethod: row.paymentMethod,
    occurredOn: row.occurredOn,
    note: row.note,
    vesPerUsd: row.vesPerUsd,
  };
}
