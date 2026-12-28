import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  DayClose,
  DriverVehicleAccount,
  OrganizationReliability,
  VehicleBalance,
} from '@vtp/shared-types';
import { NO_HISTORY, reliabilityStats } from '../site/reliability.js';
import {
  addAmounts,
  addDaysIso,
  CARRY_DAYS_LIMIT,
  DRIVER_ACCOUNT_DAYS,
  DRIVER_ACCOUNTS_LIMIT,
  CURRENCIES,
  EXPENSE_MATCH_DAYS,
  MAX_REPORT_DAYS,
  negateAmount,
  NETWORK_TIME_ZONE,
  NETWORK_UTC_OFFSET,
  toNetworkIso,
  todayInVenezuela,
  type Currency,
  type OccupancyReport,
  ORGANIZATION_TYPES,
  type OrganizationType,
  type PlatformMetrics,
  type FareSuggestionReport,
  FARE_SUGGESTION_DAYS,
  type ProfitabilityReport,
  type ProblemReportMetrics,
  PROBLEM_KINDS,
  PUNCTUAL_TOLERANCE_MINUTES,
  type PunctualityReport,
  type RouteComplaints,
  type RouteDeviations,
  ROUTE_DEVIATION_MINUTES,
  type ReferenceTotals,
  type RideCashReport,
  SALE_METHODS,
  type SalesByMethod,
  type SalesFigures,
  type SalesReport,
  TRANSPORT_MODE_LABELS,
  type TripPackMetrics,
  type TripProfitability,
  type UnitProfitability,
  type UnitProfitabilityReport,
} from '@vtp/shared-types';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  bookingPassengers,
  bookings,
  problemReports,
  tripDeviations,
  tripStopArrivals,
  trips,
} from '../bookings/bookings.schema.js';
import { cashSales } from '../cash-sales/cash-sales.schema.js';
import { totals as cashTotals } from '../cash-sales/cash-sales.service.js';
import { driverExpenses } from '../driver-tools/driver-tools.schema.js';
import { looksLikeSameExpense } from '../fleet/expense-match.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { vehicleExpenses } from '../fleet/vehicle-expenses.schema.js';
import { users } from '../identity/identity.schema.js';
import { addDays } from '../network/departures.js';
import { routeFares, routes, routeStops, stops } from '../network/network.schema.js';
import { suggestFares, type CostedTrip, type RouteForFares } from './fare-suggestions.js';
import { summarizePunctuality } from './punctuality.js';
import { buildUnit, withCarry, type TripFigures } from './day-close.js';
import { vehicleBalanceSettlements } from '../fleet/vehicle-settlements.schema.js';
import { vehicleDriverAdvances } from '../fleet/vehicle-advances.schema.js';
import { vehicleSplitRules } from '../fleet/vehicle-split.schema.js';
import { toRule } from '../fleet/vehicle-split.service.js';
import { mergeAmounts, unitResult, type Amounts } from './unit-profitability.js';
import { parcels } from '../parcels/parcels.schema.js';
import { tripClosures } from '../trip-closures/trip-closures.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { payments } from '../payments/payments.schema.js';
import { settlementEntries } from '../settlements/settlements.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A validated range of Venezuelan days and the instants that bound it: [start, end). */
export interface ReportRange {
  from: string;
  to: string;
  start: Date;
  end: Date;
}

/** `from`/`to` (`YYYY-MM-DD`, both included); the last 30 days by default. */
export function reportRange(from?: string, to?: string): ReportRange {
  const last = to ?? todayInVenezuela();
  const first = from ?? addDays(last, -29);
  for (const day of [first, last]) {
    if (!ISO_DATE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
      throw invalid('Dates must look like 2026-10-31');
    }
  }
  const days = (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000;
  if (days < 0) throw invalid('from must not be after to');
  if (days + 1 > MAX_REPORT_DAYS) throw invalid(`A report covers at most ${MAX_REPORT_DAYS} days`);
  return {
    from: first,
    to: last,
    start: new Date(`${first}T00:00:00${NETWORK_UTC_OFFSET}`),
    end: new Date(`${addDays(last, 1)}T00:00:00${NETWORK_UTC_OFFSET}`),
  };
}

const money = (value: SQL) => sql<string>`coalesce(${value}, 0)::numeric(14, 2)::text`;
const isBooking = sql`${settlementEntries.kind} = 'booking'`;
const isCancellation = sql`${settlementEntries.kind} = 'cancellation'`;
/**
 * A late-cancellation fee one line collected in cash for another (ADR-030) is money passing
 * through, not a sale: the line that went out reports it. Excluded from the sales figures.
 */
const notPassThrough = sql`not (${settlementEntries.kind} = 'ride_cancellation_fee' and ${settlementEntries.collectedBy} = 'operator' and ${settlementEntries.earned} = 0 and ${settlementEntries.commission} = 0)`;

/** Aggregates of the settlement ledger, grouped by whatever the caller adds. */
const salesColumns = {
  currency: settlementEntries.currency,
  bookings: sql<number>`(count(*) filter (where ${isBooking}))::int`,
  seats: sql<number>`coalesce(sum(${settlementEntries.seats}), 0)::int`,
  gross: money(sql`sum(${settlementEntries.gross})`),
  commission: money(sql`sum(${settlementEntries.commission})`),
  earned: money(sql`sum(${settlementEntries.earned})`),
  cancellations: sql<number>`(count(*) filter (where ${isCancellation}))::int`,
  refunded: money(sql`-sum(${settlementEntries.gross}) filter (where ${isCancellation})`),
  packSeats: sql<number>`coalesce(sum(${settlementEntries.seats}) filter (where ${bookings.tripPackId} is not null or ${taxiRides.tripPackId} is not null), 0)::int`,
};

/**
 * Entries valued in one currency at the rate frozen with them (ADR-194): dollars as they are,
 * bolívares divided by the rate; and the other way round. No rate on record: not valued.
 */
const inUsd = (amount: AnyColumn) =>
  sql`case when ${settlementEntries.currency} = 'USD' then ${amount} when ${settlementEntries.vesPerUsd} > 0 then ${amount} / ${settlementEntries.vesPerUsd} end`;
const inVes = (amount: AnyColumn) =>
  sql`case when ${settlementEntries.currency} = 'VES' then ${amount} when ${settlementEntries.vesPerUsd} > 0 then ${amount} * ${settlementEntries.vesPerUsd} end`;
const referenceColumns = {
  usdGross: money(sql`sum(${inUsd(settlementEntries.gross)})`),
  usdCommission: money(sql`sum(${inUsd(settlementEntries.commission)})`),
  usdEarned: money(sql`sum(${inUsd(settlementEntries.earned)})`),
  vesGross: money(sql`sum(${inVes(settlementEntries.gross)})`),
  vesCommission: money(sql`sum(${inVes(settlementEntries.commission)})`),
  vesEarned: money(sql`sum(${inVes(settlementEntries.earned)})`),
  unvalued: sql<number>`(count(*) filter (where ${settlementEntries.vesPerUsd} is null))::int`,
};

const byCurrency = <T extends { currency: Currency }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency));

const percent = (part: number, whole: number) => (whole ? Math.round((part * 100) / whole) : 0);

/** Read-only reports from the ledger, the departures and the platform's activity. */
@Injectable()
export class ReportsService {
  constructor(private readonly database: DatabaseService) {}

  /** The public reliability of the company and of each of its routes (ADR-128). */
  async reliability(organizationId: string): Promise<OrganizationReliability> {
    const { byOrganization, byRoute } = await reliabilityStats(this.database);
    const own = await this.database.db
      .select({ id: routes.id, name: routes.name })
      .from(routes)
      .where(eq(routes.organizationId, organizationId))
      .orderBy(routes.name);
    return {
      overall: byOrganization.get(organizationId) ?? NO_HISTORY,
      routes: own.map((r) => ({
        routeId: r.id,
        routeName: r.name,
        reliability: byRoute.get(r.id) ?? NO_HISTORY,
      })),
    };
  }

  /** The ledger rows of `where` valued in dollars and bolívares (ADR-194). */
  private async reference(where: SQL | undefined): Promise<ReferenceTotals> {
    const [row] = await this.database.db
      .select(referenceColumns)
      .from(settlementEntries)
      .where(where);
    return {
      usd: { gross: row!.usdGross, commission: row!.usdCommission, earned: row!.usdEarned },
      ves: { gross: row!.vesGross, commission: row!.vesCommission, earned: row!.vesEarned },
      unvalued: row!.unvalued,
    };
  }

  /** The same rows by how they were paid and by fare currency (ADR-194). */
  private async byMethod(where: SQL | undefined): Promise<SalesByMethod[]> {
    const rows = await this.database.db
      .select({
        method: settlementEntries.paymentMethod,
        currency: settlementEntries.currency,
        count: sql<number>`count(*)::int`,
        gross: money(sql`sum(${settlementEntries.gross})`),
      })
      .from(settlementEntries)
      .where(where)
      .groupBy(settlementEntries.paymentMethod, settlementEntries.currency);
    const order = (m: string | null) => (m === null ? 99 : SALE_METHODS.indexOf(m as never));
    return rows.sort(
      (a, b) =>
        CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency) ||
        order(a.method) - order(b.method),
    );
  }

  /**
   * Rides asked for through the platform, completed in the range and paid in cash to the driver
   * (no trip pack): real sales of the line that never touch the ledger (ADR-194). Rides the
   * driver does on their own are not rides here, so they never appear.
   */
  private async rideCash(range: ReportRange, organizationId?: string): Promise<RideCashReport> {
    const where = and(
      eq(taxiRides.status, 'completed'),
      isNull(taxiRides.tripPackId),
      isNotNull(taxiRides.fareAmount),
      gte(taxiRides.completedAt, range.start),
      lt(taxiRides.completedAt, range.end),
      organizationId ? eq(taxiRides.organizationId, organizationId) : undefined,
    );
    const rows = await this.database.db
      .select({
        currency: sql<Currency>`${taxiRides.fareCurrency}`,
        mode: taxiRides.mode,
        rides: sql<number>`count(*)::int`,
        passengers: sql<number>`coalesce(sum(${taxiRides.passengers}), 0)::int`,
        amount: money(sql`sum(${taxiRides.fareAmount})`),
      })
      .from(taxiRides)
      .where(where)
      .groupBy(taxiRides.fareCurrency, taxiRides.mode);
    const usd = sql`case when ${taxiRides.fareCurrency} = 'USD' then ${taxiRides.fareAmount} when ${taxiRides.vesPerUsd} > 0 then ${taxiRides.fareAmount} / ${taxiRides.vesPerUsd} end`;
    const ves = sql`case when ${taxiRides.fareCurrency} = 'VES' then ${taxiRides.fareAmount} when ${taxiRides.vesPerUsd} > 0 then ${taxiRides.fareAmount} * ${taxiRides.vesPerUsd} end`;
    const [ref] = await this.database.db
      .select({
        usd: money(sql`sum(${usd})`),
        ves: money(sql`sum(${ves})`),
        unvalued: sql<number>`(count(*) filter (where ${taxiRides.vesPerUsd} is null))::int`,
      })
      .from(taxiRides)
      .where(where);
    return {
      totals: rows.sort(
        (a, b) =>
          CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency) ||
          a.mode.localeCompare(b.mode),
      ),
      reference: ref!,
    };
  }

  /** Cash recorded by drivers valued at each sale's frozen rate (ADR-194). */
  private async cashReference(where: SQL | undefined) {
    const usd = sql`case when ${cashSales.currency} = 'USD' then ${cashSales.amount} when ${cashSales.vesPerUsd} > 0 then ${cashSales.amount} / ${cashSales.vesPerUsd} end`;
    const ves = sql`case when ${cashSales.currency} = 'VES' then ${cashSales.amount} when ${cashSales.vesPerUsd} > 0 then ${cashSales.amount} * ${cashSales.vesPerUsd} end`;
    const [row] = await this.database.db
      .select({
        usd: money(sql`sum(${usd})`),
        ves: money(sql`sum(${ves})`),
        unvalued: sql<number>`(count(*) filter (where ${cashSales.vesPerUsd} is null))::int`,
      })
      .from(cashSales)
      .where(where);
    return row!;
  }

  /** Sales of one operator: paid bookings minus cancellations, by currency, route and day. */
  async sales(organizationId: string, range: ReportRange): Promise<SalesReport> {
    const where = and(
      notPassThrough,
      eq(settlementEntries.organizationId, organizationId),
      gte(settlementEntries.createdAt, range.start),
      lt(settlementEntries.createdAt, range.end),
    );
    const db = this.database.db;
    const totals = await db
      .select(salesColumns)
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(where)
      .groupBy(settlementEntries.currency);
    const byRoute = await db
      .select({ ...salesColumns, route: { id: routes.id, name: routes.name } })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(where)
      .groupBy(routes.id, routes.name, settlementEntries.currency)
      .orderBy(asc(routes.name));
    // Rides (taxi, mototaxi) have no route: one row per mode, so the rows add up to the totals.
    const byRide = await db
      .select({ ...salesColumns, mode: taxiRides.mode })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(where)
      .groupBy(taxiRides.mode, settlementEntries.currency)
      .orderBy(asc(taxiRides.mode));
    // The zone is a fixed constant written into the SQL (not a parameter), so the same expression
    // matches in SELECT and GROUP BY.
    const zone = sql.raw(`'${NETWORK_TIME_ZONE}'`);
    const day = sql<string>`to_char(${settlementEntries.createdAt} at time zone ${zone}, 'YYYY-MM-DD')`;
    const byDay = await db
      .select({ ...salesColumns, date: day })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(where)
      .groupBy(day, settlementEntries.currency)
      .orderBy(asc(day));
    // Cash paid to drivers (ADR-033), by the day it was recorded; voided records left out.
    const cashRows = await db
      .select({
        route: { id: routes.id, name: routes.name },
        currency: cashSales.currency,
        passengers: sql<number>`sum(${cashSales.passengers})::int`,
        amount: sql<string>`sum(${cashSales.amount})::numeric(14, 2)::text`,
      })
      .from(cashSales)
      .innerJoin(routes, eq(routes.id, cashSales.routeId))
      .where(
        and(
          eq(cashSales.organizationId, organizationId),
          gte(cashSales.serviceDate, range.from),
          lte(cashSales.serviceDate, range.to),
          isNull(cashSales.voidedAt),
        ),
      )
      .groupBy(routes.id, routes.name, cashSales.currency)
      .orderBy(asc(routes.name));
    return {
      from: range.from,
      to: range.to,
      totals: byCurrency(totals as SalesFigures[]),
      byRoute: [
        ...(byRoute as SalesReport['byRoute']),
        ...byRide.map(({ mode, ...figures }) => ({
          ...figures,
          route: { id: `ride:${mode}`, name: TRANSPORT_MODE_LABELS[mode] },
        })),
      ],
      byDay: byDay as SalesReport['byDay'],
      reference: await this.reference(where),
      byMethod: await this.byMethod(where),
      rideCash: await this.rideCash(range, organizationId),
      cash: {
        totals: cashTotals(cashRows),
        reference: await this.cashReference(
          and(
            eq(cashSales.organizationId, organizationId),
            gte(cashSales.serviceDate, range.from),
            lte(cashSales.serviceDate, range.to),
            isNull(cashSales.voidedAt),
          ),
        ),
        byRoute: cashRows,
      },
    };
  }

  /**
   * What each departure of the range earned for the organization against the costs the driver
   * chose to share (ADR-199). Costs a driver kept private never appear, and earnings are the
   * organization's own ledger lines (net of commission and refunds): cash sold by the driver
   * outside the ledger is not counted, so a departure with only shared costs can look worse than
   * it was.
   */
  async profitability(organizationId: string, range: ReportRange): Promise<ProfitabilityReport> {
    const db = this.database.db;
    const inRange = and(
      eq(trips.organizationId, organizationId),
      gte(trips.serviceDate, range.from),
      lte(trips.serviceDate, range.to),
    );
    const earnedRows = await db
      .select({
        tripId: bookings.tripId,
        currency: settlementEntries.currency,
        amount: money(sql`sum(${settlementEntries.earned})`),
      })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          eq(settlementEntries.organizationId, organizationId),
          eq(settlementEntries.payee, 'organization'),
          inRange,
        ),
      )
      .groupBy(bookings.tripId, settlementEntries.currency);
    const costRows = await db
      .select({
        tripId: driverExpenses.tripId,
        currency: driverExpenses.currency,
        amount: money(sql`sum(${driverExpenses.amount})`),
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .where(and(eq(driverExpenses.sharedWithOrganization, true), inRange))
      .groupBy(driverExpenses.tripId, driverExpenses.currency);

    const ids = [...new Set([...earnedRows, ...costRows].map((r) => r.tripId!))];
    if (ids.length === 0) return { from: range.from, to: range.to, trips: [], withCosts: 0 };
    const details = await db
      .select({
        id: trips.id,
        routeName: routes.name,
        serviceDate: trips.serviceDate,
        departsAt: trips.departsAt,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(users, eq(users.id, trips.driverUserId))
      .where(inArray(trips.id, ids));

    const rows: TripProfitability[] = details.map((trip) => {
      const earned = earnedRows
        .filter((r) => r.tripId === trip.id)
        .map((r) => ({ currency: r.currency as Currency, amount: r.amount }));
      const sharedCosts = costRows
        .filter((r) => r.tripId === trip.id)
        .map((r) => ({ currency: r.currency as Currency, amount: r.amount }));
      // No conversion between currencies: a cost in one currency only gets a result when the
      // departure also earned in it, or earned nothing at all.
      const net = sharedCosts
        .filter((cost) => earned.length === 0 || earned.some((e) => e.currency === cost.currency))
        .map((cost) => ({
          currency: cost.currency,
          amount: addAmounts(
            earned.find((e) => e.currency === cost.currency)?.amount ?? '0.00',
            negateAmount(cost.amount),
          ),
        }));
      return {
        tripId: trip.id,
        routeName: trip.routeName,
        serviceDate: trip.serviceDate,
        departsAt: toNetworkIso(trip.departsAt),
        driver:
          trip.firstName || trip.lastName
            ? { firstName: trip.firstName, lastName: trip.lastName }
            : null,
        earned,
        sharedCosts,
        net,
        atLoss: net.some((n) => Number(n.amount) < 0),
      };
    });
    rows.sort(
      (a, b) => Number(b.atLoss) - Number(a.atLoss) || b.departsAt.localeCompare(a.departsAt),
    );
    return {
      from: range.from,
      to: range.to,
      trips: rows,
      withCosts: rows.filter((r) => r.sharedCosts.length > 0).length,
    };
  }

  /**
   * One day, vehicle by vehicle (ADR-318): app sales, cash, parcels collected, and the costs the
   * company wrote or the drivers shared, for the day's departures that were not cancelled. A
   * departure with no vehicle assigned gets its own line.
   */
  async dayClose(
    organizationId: string,
    date: string,
    /** Only this vehicle (ADR-333): the account of one vehicle without the whole company's. */
    onlyVehicleId?: string,
  ): Promise<DayClose> {
    const close = await this.closeOfDay(organizationId, date, onlyVehicleId);
    const db = this.database.db;
    // A vehicle with a rule shows up even on a day it did nothing when it carries a balance.
    const rules = await db
      .select({ vehicleId: vehicleSplitRules.vehicleId })
      .from(vehicleSplitRules)
      .where(
        and(
          eq(vehicleSplitRules.organizationId, organizationId),
          onlyVehicleId ? eq(vehicleSplitRules.vehicleId, onlyVehicleId) : undefined,
        ),
      );
    if (rules.length === 0) return close;
    const ruled = rules.map((r) => r.vehicleId);
    // The account carries from the day after the latest settlement, looking back at most
    // CARRY_DAYS_LIMIT days (ADR-331).
    const settlements = await db
      .select({
        id: vehicleBalanceSettlements.id,
        vehicleId: vehicleBalanceSettlements.vehicleId,
        throughDay: vehicleBalanceSettlements.throughDay,
      })
      .from(vehicleBalanceSettlements)
      .where(
        and(
          eq(vehicleBalanceSettlements.organizationId, organizationId),
          lte(vehicleBalanceSettlements.throughDay, date),
        ),
      )
      .orderBy(
        desc(vehicleBalanceSettlements.throughDay),
        desc(vehicleBalanceSettlements.createdAt),
      );
    const latest = new Map<string, { id: string; throughDay: string }>();
    for (const s of settlements) if (!latest.has(s.vehicleId)) latest.set(s.vehicleId, s);
    const earliest = addDaysIso(date, -CARRY_DAYS_LIMIT);
    const carried = new Map<string, Amounts[]>();
    for (let day = earliest; day < date; day = addDaysIso(day, 1)) {
      const needed = ruled.filter((id) => day > (latest.get(id)?.throughDay ?? ''));
      if (needed.length === 0) continue;
      const past = await this.closeOfDay(organizationId, day, onlyVehicleId);
      for (const unit of past.units) {
        if (!unit.vehicleId || !unit.split || !needed.includes(unit.vehicleId)) continue;
        carried.set(unit.vehicleId, [
          ...(carried.get(unit.vehicleId) ?? []),
          unit.split.driverBalance,
        ]);
      }
    }
    const carriedOf = (id: string) => mergeAmounts(...(carried.get(id) ?? []));
    const units = close.units.map((unit) =>
      unit.split && unit.vehicleId
        ? {
            ...unit,
            split: withCarry(
              unit.split,
              carriedOf(unit.vehicleId),
              latest.get(unit.vehicleId) ?? null,
            ),
          }
        : unit,
    );
    const shown = new Set(units.map((u) => u.vehicleId));
    const missing = onlyVehicleId
      ? shown.has(onlyVehicleId)
        ? []
        : [onlyVehicleId]
      : [...carried.keys()].filter(
          (id) => !shown.has(id) && carriedOf(id).some((a) => Number(a.amount) !== 0),
        );
    if (missing.length) {
      const [rows, ruleRows] = await Promise.all([
        db
          .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
          .from(vehicles)
          .where(and(eq(vehicles.organizationId, organizationId), inArray(vehicles.id, missing))),
        db
          .select()
          .from(vehicleSplitRules)
          .where(eq(vehicleSplitRules.organizationId, organizationId)),
      ]);
      for (const v of rows) {
        const rule = ruleRows.find((r) => r.vehicleId === v.id);
        if (!rule) continue;
        const idle = buildUnit(
          { vehicleId: v.id, plate: v.plate, label: v.label },
          [],
          [],
          [],
          toRule(rule),
        );
        units.push({
          ...idle,
          split: withCarry(idle.split!, carriedOf(v.id), latest.get(v.id) ?? null),
        });
      }
    }
    return { ...close, units };
  }

  /**
   * The accounts of the vehicles with a sharing rule that this user drove in the last month
   * (ADR-340), newest trip first. Only what the driver needs: where the account stands.
   */
  async driverAccounts(userId: string): Promise<DriverVehicleAccount[]> {
    const db = this.database.db;
    const since = addDaysIso(todayInVenezuela(), -DRIVER_ACCOUNT_DAYS);
    const rows = await db
      .select({
        organizationId: trips.organizationId,
        organizationName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        vehicleId: vehicles.id,
        plate: vehicles.plate,
        label: vehicles.label,
      })
      .from(trips)
      .innerJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .innerJoin(vehicleSplitRules, eq(vehicleSplitRules.vehicleId, vehicles.id))
      .innerJoin(organizations, eq(organizations.id, trips.organizationId))
      .where(
        and(
          eq(trips.driverUserId, userId),
          ne(trips.status, 'cancelled'),
          gte(trips.serviceDate, since),
        ),
      )
      .groupBy(
        trips.organizationId,
        organizations.tradeName,
        organizations.legalName,
        vehicles.id,
        vehicles.plate,
        vehicles.label,
      )
      .orderBy(desc(sql`max(${trips.departsAt})`))
      .limit(DRIVER_ACCOUNTS_LIMIT);
    const accounts: DriverVehicleAccount[] = [];
    for (const row of rows) {
      const { split } = await this.vehicleBalance(row.organizationId, row.vehicleId);
      if (!split) continue;
      accounts.push({
        vehicleId: row.vehicleId,
        plate: row.plate,
        label: row.label,
        organizationName: row.organizationName,
        accumulated: split.accumulated,
        carried: split.carried,
        settledThrough: split.settledThrough,
        rule: split.rule,
        myAdvances: (
          await db
            .select({
              id: vehicleDriverAdvances.id,
              givenOn: vehicleDriverAdvances.givenOn,
              amount: vehicleDriverAdvances.amount,
              currency: vehicleDriverAdvances.currency,
              note: vehicleDriverAdvances.note,
            })
            .from(vehicleDriverAdvances)
            .where(
              and(
                eq(vehicleDriverAdvances.vehicleId, row.vehicleId),
                eq(vehicleDriverAdvances.driverUserId, userId),
                gte(vehicleDriverAdvances.givenOn, since),
              ),
            )
            .orderBy(desc(vehicleDriverAdvances.givenOn))
            .limit(20)
        ).map((a) => ({ ...a })),
      });
    }
    return accounts;
  }

  /** The account of one vehicle as of today (ADR-333); 404 for a vehicle of another company. */
  async vehicleBalance(organizationId: string, vehicleId: string): Promise<VehicleBalance> {
    const [vehicle] = await this.database.db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(and(eq(vehicles.id, vehicleId), eq(vehicles.organizationId, organizationId)));
    if (!vehicle) throw new ApiException('NOT_FOUND', 'Vehicle not found', HttpStatus.NOT_FOUND);
    const date = todayInVenezuela();
    const close = await this.dayClose(organizationId, date, vehicleId);
    return { date, split: close.units.find((u) => u.vehicleId === vehicleId)?.split ?? null };
  }

  private async closeOfDay(
    organizationId: string,
    date: string,
    onlyVehicleId?: string,
  ): Promise<DayClose> {
    const db = this.database.db;
    const dayTrips = await db
      .select({
        id: trips.id,
        vehicleId: trips.vehicleId,
        departsAt: trips.departsAt,
        arrivedAt: trips.arrivedAt,
        route: routes.name,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(users, eq(users.id, trips.driverUserId))
      .where(
        and(
          eq(trips.organizationId, organizationId),
          eq(trips.serviceDate, date),
          eq(trips.status, 'scheduled'),
          onlyVehicleId ? eq(trips.vehicleId, onlyVehicleId) : undefined,
        ),
      );
    const tripIds = dayTrips.map((t) => t.id);
    const byTrip = <T extends { tripId: string | null; currency: string; amount: string }>(
      rows: T[],
      id: string,
    ): Amounts =>
      rows
        .filter((r) => r.tripId === id)
        .map((r) => ({ currency: r.currency as Currency, amount: r.amount }));
    const none = <T>() => Promise.resolve<T[]>([]);
    const [earned, collected, recorded, parcelRows, closures] = tripIds.length
      ? await Promise.all([
          db
            .select({
              tripId: bookings.tripId,
              currency: settlementEntries.currency,
              amount: money(sql`sum(${settlementEntries.earned})`),
            })
            .from(settlementEntries)
            .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
            .where(
              and(
                eq(settlementEntries.organizationId, organizationId),
                eq(settlementEntries.payee, 'organization'),
                inArray(bookings.tripId, tripIds),
              ),
            )
            .groupBy(bookings.tripId, settlementEntries.currency),
          db
            .select({
              tripId: bookings.tripId,
              currency: bookings.currency,
              amount: money(sql`sum(${bookings.totalAmount})`),
            })
            .from(bookings)
            .where(
              and(
                inArray(bookings.tripId, tripIds),
                eq(bookings.payOnBoarding, true),
                isNotNull(bookings.cashCollectedAt),
                eq(bookings.status, 'confirmed'),
              ),
            )
            .groupBy(bookings.tripId, bookings.currency),
          db
            .select({
              tripId: cashSales.tripId,
              currency: cashSales.currency,
              amount: money(sql`sum(${cashSales.amount})`),
            })
            .from(cashSales)
            .where(
              and(
                eq(cashSales.organizationId, organizationId),
                isNull(cashSales.voidedAt),
                inArray(cashSales.tripId, tripIds),
              ),
            )
            .groupBy(cashSales.tripId, cashSales.currency),
          db
            .select({
              tripId: parcels.tripId,
              currency: parcels.currency,
              collected: isNotNull(parcels.collectedAt),
              amount: money(sql`sum(${parcels.amount})`),
            })
            .from(parcels)
            .where(
              and(
                eq(parcels.organizationId, organizationId),
                inArray(parcels.tripId, tripIds),
                ne(parcels.status, 'cancelled'),
              ),
            )
            .groupBy(parcels.tripId, parcels.currency, isNotNull(parcels.collectedAt)),
          db.select().from(tripClosures).where(inArray(tripClosures.tripId, tripIds)),
        ])
      : [
          await none<never>(),
          await none<never>(),
          await none<never>(),
          await none<never>(),
          await none<never>(),
        ];
    const vehicleIds = [
      ...new Set(dayTrips.map((t) => t.vehicleId).filter((id): id is string => !!id)),
    ];
    const [companyRows, sharedRows, plates, loose] = await Promise.all([
      db
        .select({
          vehicleId: vehicleExpenses.vehicleId,
          currency: vehicleExpenses.currency,
          amount: money(sql`sum(${vehicleExpenses.amount})`),
        })
        .from(vehicleExpenses)
        .where(
          and(
            eq(vehicleExpenses.organizationId, organizationId),
            eq(vehicleExpenses.spentOn, date),
            onlyVehicleId ? eq(vehicleExpenses.vehicleId, onlyVehicleId) : undefined,
          ),
        )
        .groupBy(vehicleExpenses.vehicleId, vehicleExpenses.currency),
      tripIds.length
        ? db
            .select({
              vehicleId: trips.vehicleId,
              currency: driverExpenses.currency,
              amount: money(sql`sum(${driverExpenses.amount})`),
            })
            .from(driverExpenses)
            .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
            .where(
              and(
                eq(driverExpenses.sharedWithOrganization, true),
                inArray(trips.id, tripIds),
                notExists(
                  db
                    .select({ one: sql`1` })
                    .from(vehicleExpenses)
                    .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
                ),
              ),
            )
            .groupBy(trips.vehicleId, driverExpenses.currency)
        : Promise.resolve([]),
      db
        .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
        .from(vehicles)
        .where(eq(vehicles.organizationId, organizationId)),
      onlyVehicleId
        ? Promise.resolve([])
        : db
            .select({
              currency: cashSales.currency,
              amount: money(sql`sum(${cashSales.amount})`),
            })
            .from(cashSales)
            .where(
              and(
                eq(cashSales.organizationId, organizationId),
                eq(cashSales.serviceDate, date),
                isNull(cashSales.voidedAt),
                isNull(cashSales.tripId),
              ),
            )
            .groupBy(cashSales.currency),
    ]);

    const figures = (trip: (typeof dayTrips)[number]): TripFigures => {
      const closure = closures.find((c) => c.tripId === trip.id);
      const parcelsOf = (collected: boolean) => parcelRows.filter((r) => r.collected === collected);
      return {
        trip: {
          tripId: trip.id,
          departsAt: toNetworkIso(trip.departsAt),
          route: trip.route,
          driver:
            trip.firstName || trip.lastName ? `${trip.firstName} ${trip.lastName}`.trim() : null,
          arrived: Boolean(trip.arrivedAt),
          closure: closure
            ? {
                status: closure.status,
                declared: closure.declaredCash,
                discrepancies: closure.discrepancies.length,
              }
            : null,
        },
        appSales: byTrip(earned, trip.id),
        cashExpected: mergeAmounts(byTrip(collected, trip.id), byTrip(recorded, trip.id)),
        parcelsCollected: byTrip(parcelsOf(true), trip.id),
        parcelsPending: byTrip(parcelsOf(false), trip.id),
      };
    };
    const forVehicle = (
      id: string | null,
      rows: { vehicleId: string | null; currency: string; amount: string }[],
    ) =>
      rows
        .filter((r) => r.vehicleId === id)
        .map((r) => ({ currency: r.currency as Currency, amount: r.amount }));
    const rules = new Map(
      (
        await db
          .select()
          .from(vehicleSplitRules)
          .where(eq(vehicleSplitRules.organizationId, organizationId))
      ).map((row) => [row.vehicleId, toRule(row)]),
    );
    const advanceRows = await db
      .select({
        vehicleId: vehicleDriverAdvances.vehicleId,
        currency: vehicleDriverAdvances.currency,
        amount: money(sql`sum(${vehicleDriverAdvances.amount})`),
      })
      .from(vehicleDriverAdvances)
      .where(
        and(
          eq(vehicleDriverAdvances.organizationId, organizationId),
          eq(vehicleDriverAdvances.givenOn, date),
          onlyVehicleId ? eq(vehicleDriverAdvances.vehicleId, onlyVehicleId) : undefined,
        ),
      )
      .groupBy(vehicleDriverAdvances.vehicleId, vehicleDriverAdvances.currency);
    const unitIds = [
      ...new Set([
        ...vehicleIds,
        ...companyRows.map((r) => r.vehicleId),
        ...advanceRows.map((r) => r.vehicleId),
      ]),
    ];
    const units = unitIds.map((id) => {
      const plate = plates.find((p) => p.id === id);
      return buildUnit(
        { vehicleId: id, plate: plate?.plate ?? null, label: plate?.label ?? null },
        dayTrips.filter((t) => t.vehicleId === id).map(figures),
        forVehicle(id, companyRows),
        forVehicle(id, sharedRows),
        id ? (rules.get(id) ?? null) : null,
        forVehicle(id, advanceRows),
      );
    });
    const unassigned = dayTrips.filter((t) => !t.vehicleId);
    if (unassigned.length > 0) {
      units.push(
        buildUnit(
          { vehicleId: null, plate: null, label: null },
          unassigned.map(figures),
          [],
          forVehicle(null, sharedRows),
        ),
      );
    }
    // Units with something to review first, then by plate.
    units.sort(
      (a, b) => b.toReview - a.toReview || (a.plate ?? '\uffff').localeCompare(b.plate ?? '\uffff'),
    );
    return {
      date,
      units,
      unassignedCash: loose.map((r) => ({ currency: r.currency as Currency, amount: r.amount })),
    };
  }

  /**
   * What each vehicle earned in the range against what the company wrote for it and what drivers
   * shared on its departures (ADR-290). Earnings are the organization's ledger lines of the
   * departures that ran with that vehicle; a departure without an assigned vehicle is not
   * counted. If a driver shares a cost the company also wrote, it counts twice: the guide says so.
   */
  async unitProfitability(
    organizationId: string,
    range: ReportRange,
  ): Promise<UnitProfitabilityReport> {
    const db = this.database.db;
    const inRange = and(
      eq(trips.organizationId, organizationId),
      isNotNull(trips.vehicleId),
      gte(trips.serviceDate, range.from),
      lte(trips.serviceDate, range.to),
    );
    const earnedRows = await db
      .select({
        vehicleId: trips.vehicleId,
        currency: settlementEntries.currency,
        amount: money(sql`sum(${settlementEntries.earned})`),
      })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          eq(settlementEntries.organizationId, organizationId),
          eq(settlementEntries.payee, 'organization'),
          inRange,
        ),
      )
      .groupBy(trips.vehicleId, settlementEntries.currency);
    const sharedRows = await db
      .select({
        vehicleId: trips.vehicleId,
        currency: driverExpenses.currency,
        amount: money(sql`sum(${driverExpenses.amount})`),
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          inRange,
          // A shared cost a company cost covers is the same money: only the company one counts.
          notExists(
            db
              .select({ one: sql`1` })
              .from(vehicleExpenses)
              .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
          ),
        ),
      )
      .groupBy(trips.vehicleId, driverExpenses.currency);
    const companyRows = await db
      .select({
        vehicleId: vehicleExpenses.vehicleId,
        currency: vehicleExpenses.currency,
        amount: money(sql`sum(${vehicleExpenses.amount})`),
      })
      .from(vehicleExpenses)
      .where(
        and(
          eq(vehicleExpenses.organizationId, organizationId),
          gte(vehicleExpenses.spentOn, range.from),
          lte(vehicleExpenses.spentOn, range.to),
        ),
      )
      .groupBy(vehicleExpenses.vehicleId, vehicleExpenses.currency);
    // Costs one by one, to tell the ones that cover a shared cost and the ones that look like one.
    const companyLines = await db
      .select({
        vehicleId: vehicleExpenses.vehicleId,
        kind: vehicleExpenses.kind,
        currency: vehicleExpenses.currency,
        amount: vehicleExpenses.amount,
        spentOn: vehicleExpenses.spentOn,
        covers: vehicleExpenses.coversDriverExpenseId,
        reviewed: vehicleExpenses.duplicateReviewedAt,
      })
      .from(vehicleExpenses)
      .where(
        and(
          eq(vehicleExpenses.organizationId, organizationId),
          gte(vehicleExpenses.spentOn, addDays(range.from, -EXPENSE_MATCH_DAYS)),
          lte(vehicleExpenses.spentOn, addDays(range.to, EXPENSE_MATCH_DAYS)),
        ),
      )
      .limit(5000);
    const sharedLines = await db
      .select({
        vehicleId: trips.vehicleId,
        kind: driverExpenses.kind,
        currency: driverExpenses.currency,
        amount: driverExpenses.amount,
        spentOn: driverExpenses.spentOn,
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          inRange,
          notExists(
            db
              .select({ one: sql`1` })
              .from(vehicleExpenses)
              .where(eq(vehicleExpenses.coversDriverExpenseId, driverExpenses.id)),
          ),
        ),
      )
      .limit(5000);
    const tripCounts = await db
      .select({ vehicleId: trips.vehicleId, trips: count() })
      .from(trips)
      .where(inRange)
      .groupBy(trips.vehicleId);

    const ids = [
      ...new Set([...earnedRows, ...sharedRows, ...companyRows].map((r) => r.vehicleId!)),
    ];
    if (ids.length === 0)
      return { from: range.from, to: range.to, units: [], withCosts: 0, possibleDuplicates: 0 };
    const details = await db
      .select({ id: vehicles.id, plate: vehicles.plate, label: vehicles.label })
      .from(vehicles)
      .where(and(eq(vehicles.organizationId, organizationId), inArray(vehicles.id, ids)));
    const amountsOf = (
      rows: { vehicleId: string | null; currency: string; amount: string }[],
      id: string,
    ) =>
      rows
        .filter((r) => r.vehicleId === id)
        .map((r) => ({ currency: r.currency as Currency, amount: r.amount }));

    const units: UnitProfitability[] = details.map((vehicle) => {
      const earned = amountsOf(earnedRows, vehicle.id);
      const companyCosts = amountsOf(companyRows, vehicle.id);
      const sharedCosts = amountsOf(sharedRows, vehicle.id);
      const { net, atLoss } = unitResult(earned, companyCosts, sharedCosts);
      const own = companyLines.filter(
        (c) => c.vehicleId === vehicle.id && c.spentOn >= range.from && c.spentOn <= range.to,
      );
      const shared = sharedLines.filter((l) => l.vehicleId === vehicle.id);
      return {
        vehicleId: vehicle.id,
        plate: vehicle.plate,
        label: vehicle.label,
        trips: tripCounts.find((t) => t.vehicleId === vehicle.id)?.trips ?? 0,
        earned,
        companyCosts,
        sharedCosts,
        net,
        atLoss,
        linkedExpenses: own.filter((c) => c.covers).length,
        possibleDuplicates: own.filter(
          (c) => !c.covers && !c.reviewed && shared.some((l) => looksLikeSameExpense(c, l)),
        ).length,
      };
    });
    units.sort((a, b) => Number(b.atLoss) - Number(a.atLoss) || a.plate.localeCompare(b.plate));
    return {
      from: range.from,
      to: range.to,
      units,
      withCosts: units.filter((u) => u.companyCosts.length + u.sharedCosts.length > 0).length,
      possibleDuplicates: units.reduce((sum, u) => sum + u.possibleDuplicates, 0),
    };
  }

  /**
   * Break-even fare per route from the costs drivers shared over the last
   * `FARE_SUGGESTION_DAYS` days and the kilometers the company wrote on its routes (ADR-200).
   */
  async fareSuggestions(organizationId: string): Promise<FareSuggestionReport> {
    const db = this.database.db;
    // Up to tomorrow: drivers can already note the costs of the next departure (ADR-199).
    const to = addDays(todayInVenezuela(), 1);
    const range = reportRange(addDays(to, -(FARE_SUGGESTION_DAYS - 1)), to);
    const inRange = and(
      eq(trips.organizationId, organizationId),
      gte(trips.serviceDate, range.from),
      lte(trips.serviceDate, range.to),
    );
    const costRows = await db
      .select({
        tripId: driverExpenses.tripId,
        currency: driverExpenses.currency,
        cost: sql<string>`sum(${driverExpenses.amount})::text`,
        km: routes.distanceKm,
      })
      .from(driverExpenses)
      .innerJoin(trips, eq(trips.id, driverExpenses.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(driverExpenses.sharedWithOrganization, true),
          sql`${routes.distanceKm} is not null`,
          inRange,
        ),
      )
      .groupBy(driverExpenses.tripId, driverExpenses.currency, routes.distanceKm);
    const costed: CostedTrip[] = costRows.map((r) => ({
      tripId: r.tripId!,
      currency: r.currency as Currency,
      cost: Number(r.cost),
      km: Number(r.km),
    }));

    const routeRows = await db
      .select({ id: routes.id, name: routes.name, distanceKm: routes.distanceKm })
      .from(routes)
      .where(and(eq(routes.organizationId, organizationId), eq(routes.status, 'active')))
      .orderBy(asc(routes.name));
    const routeIds = routeRows.map((r) => r.id);
    if (routeIds.length === 0) return suggestFares(costed, [], FARE_SUGGESTION_DAYS);
    const sold = await db
      .select({
        tripId: trips.id,
        routeId: trips.routeId,
        seats: sql<number>`count(${bookingPassengers.id})::int`,
      })
      .from(bookingPassengers)
      .innerJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
      .innerJoin(trips, eq(trips.id, bookingPassengers.tripId))
      .where(
        and(
          inRange,
          ne(trips.status, 'cancelled'),
          eq(bookings.status, 'confirmed'),
          eq(bookingPassengers.active, true),
          inArray(trips.routeId, routeIds),
        ),
      )
      .groupBy(trips.id, trips.routeId);
    const stopsOf = await db
      .select({
        routeId: routeStops.routeId,
        stopId: routeStops.stopId,
        sequence: routeStops.sequence,
      })
      .from(routeStops)
      .where(inArray(routeStops.routeId, routeIds));
    const fares = await db.select().from(routeFares).where(inArray(routeFares.routeId, routeIds));
    const forFares: RouteForFares[] = routeRows.map((route) => {
      const own = sold.filter((t) => t.routeId === route.id);
      const ordered = stopsOf
        .filter((s) => s.routeId === route.id)
        .sort((a, b) => a.sequence - b.sequence);
      const first = ordered[0]?.stopId;
      const last = ordered[ordered.length - 1]?.stopId;
      const currentFare: RouteForFares['currentFare'] = {};
      for (const fare of fares) {
        if (fare.routeId === route.id && fare.fromStopId === first && fare.toStopId === last) {
          currentFare[fare.currency as Currency] = fare.amount;
        }
      }
      return {
        routeId: route.id,
        routeName: route.name,
        distanceKm: route.distanceKm,
        averageSeats: own.length ? own.reduce((sum, t) => sum + t.seats, 0) / own.length : null,
        currentFare,
      };
    });
    return suggestFares(costed, forFares, FARE_SUGGESTION_DAYS);
  }

  /** Seats sold and boarded on each departure of the range (by service date). */
  async occupancy(organizationId: string, range: ReportRange): Promise<OccupancyReport> {
    const sold = sql<number>`(count(${bookingPassengers.id}) filter (where ${bookings.status} = 'confirmed' and ${bookingPassengers.active}))::int`;
    const boarded = sql<number>`(count(${bookingPassengers.id}) filter (where ${bookingPassengers.boardedAt} is not null))::int`;
    const rows = await this.database.db
      .select({
        tripId: trips.id,
        route: { id: routes.id, name: routes.name },
        serviceDate: trips.serviceDate,
        departsAt: trips.departsAt,
        capacity: trips.capacity,
        soldSeats: sold,
        boardedSeats: boarded,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(bookingPassengers, eq(bookingPassengers.tripId, trips.id))
      .leftJoin(bookings, eq(bookings.id, bookingPassengers.bookingId))
      .where(
        and(
          eq(trips.organizationId, organizationId),
          ne(trips.status, 'cancelled'),
          gte(trips.serviceDate, range.from),
          lte(trips.serviceDate, range.to),
        ),
      )
      .groupBy(trips.id, routes.id, routes.name)
      .orderBy(asc(trips.departsAt));
    const departures = rows
      .filter((r) => r.soldSeats > 0)
      .map((r) => ({
        ...r,
        departsAt: toNetworkIso(r.departsAt),
        occupancy: percent(r.soldSeats, r.capacity),
      }));
    const routesSeen = new Map<string, OccupancyReport['byRoute'][number]>();
    for (const d of departures) {
      const entry = routesSeen.get(d.route.id) ?? {
        route: d.route,
        departures: 0,
        capacity: 0,
        soldSeats: 0,
        boardedSeats: 0,
        occupancy: 0,
      };
      entry.departures += 1;
      entry.capacity += d.capacity;
      entry.soldSeats += d.soldSeats;
      entry.boardedSeats += d.boardedSeats;
      entry.occupancy = percent(entry.soldSeats, entry.capacity);
      routesSeen.set(d.route.id, entry);
    }
    return {
      from: range.from,
      to: range.to,
      departures,
      byRoute: [...routesSeen.values()].sort((a, b) =>
        a.route.name.localeCompare(b.route.name, 'es'),
      ),
    };
  }

  /**
   * Schedule against what the drivers marked (ADR-157): departures that left in the range and,
   * per route, how late each stop was reached. No migration: it reads `trips.departed_at`,
   * `trip_stop_arrivals` and the route's minutes from the origin.
   */
  async punctuality(organizationId: string, range: ReportRange): Promise<PunctualityReport> {
    const [complaints, deviations] = await Promise.all([
      this.complaints(organizationId, range),
      this.deviations(organizationId, range),
    ]);
    const tripRows = await this.database.db
      .select({
        tripId: trips.id,
        routeId: trips.routeId,
        routeName: routes.name,
        departsAt: trips.departsAt,
        departedAt: trips.departedAt,
        arrivedAt: trips.arrivedAt,
      })
      .from(trips)
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(trips.organizationId, organizationId),
          ne(trips.status, 'cancelled'),
          isNotNull(trips.departedAt),
          gte(trips.serviceDate, range.from),
          lte(trips.serviceDate, range.to),
        ),
      );
    const left = tripRows.flatMap((r) =>
      r.departedAt ? [{ ...r, departedAt: r.departedAt }] : [],
    );
    if (left.length === 0) {
      return {
        from: range.from,
        to: range.to,
        toleranceMinutes: PUNCTUAL_TOLERANCE_MINUTES,
        routes: [],
        complaints,
        deviations,
      };
    }
    const [stopRows, arrivals] = await Promise.all([
      this.database.db
        .select({
          routeId: routeStops.routeId,
          stopId: routeStops.stopId,
          stopName: stops.name,
          sequence: routeStops.sequence,
          minutesFromOrigin: routeStops.minutesFromOrigin,
        })
        .from(routeStops)
        .innerJoin(stops, eq(stops.id, routeStops.stopId))
        .where(inArray(routeStops.routeId, [...new Set(left.map((t) => t.routeId))])),
      this.database.db
        .select({
          tripId: tripStopArrivals.tripId,
          stopId: tripStopArrivals.stopId,
          arrivedAt: tripStopArrivals.arrivedAt,
        })
        .from(tripStopArrivals)
        .where(
          inArray(
            tripStopArrivals.tripId,
            left.map((t) => t.tripId),
          ),
        ),
    ]);
    return {
      from: range.from,
      to: range.to,
      toleranceMinutes: PUNCTUAL_TOLERANCE_MINUTES,
      routes: summarizePunctuality(left, stopRows, arrivals),
      complaints,
      deviations,
    };
  }

  /**
   * Cars that left their route for at least `ROUTE_DEVIATION_MINUTES` while sharing their position,
   * per route, by the trip's service date (ADR-178). Shorter blips are not counted.
   */
  private async deviations(organizationId: string, range: ReportRange): Promise<RouteDeviations[]> {
    const rows = await this.database.db
      .select({
        routeId: routes.id,
        routeName: routes.name,
        trips: sql<number>`count(distinct ${trips.id})::int`,
        episodes: sql<number>`count(*)::int`,
        worstMeters: sql<number>`max(${tripDeviations.maxMeters})::int`,
      })
      .from(tripDeviations)
      .innerJoin(trips, eq(trips.id, tripDeviations.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(trips.organizationId, organizationId),
          gte(trips.serviceDate, range.from),
          lte(trips.serviceDate, range.to),
          sql`${tripDeviations.lastSeenAt} - ${tripDeviations.startedAt} >= make_interval(mins => ${ROUTE_DEVIATION_MINUTES})`,
        ),
      )
      .groupBy(routes.id, routes.name);
    return rows
      .map((row) => ({
        route: { id: row.routeId, name: row.routeName },
        trips: row.trips,
        episodes: row.episodes,
        worstMeters: row.worstMeters,
      }))
      .sort((a, b) => b.trips - a.trips || a.route.name.localeCompare(b.route.name, 'es'));
  }

  /** Passenger problem reports on the trips of the range, counted per route and kind (ADR-160). */
  private async complaints(organizationId: string, range: ReportRange): Promise<RouteComplaints[]> {
    const rows = await this.database.db
      .select({
        routeId: routes.id,
        routeName: routes.name,
        kind: problemReports.kind,
        total: sql<number>`count(*)::int`,
      })
      .from(problemReports)
      .innerJoin(trips, eq(trips.id, problemReports.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(problemReports.organizationId, organizationId),
          gte(trips.serviceDate, range.from),
          lte(trips.serviceDate, range.to),
        ),
      )
      .groupBy(routes.id, routes.name, problemReports.kind);
    const byRoute = new Map<string, RouteComplaints>();
    for (const row of rows) {
      const entry = byRoute.get(row.routeId) ?? {
        route: { id: row.routeId, name: row.routeName },
        total: 0,
        byKind: Object.fromEntries(
          PROBLEM_KINDS.map((kind) => [kind, 0]),
        ) as RouteComplaints['byKind'],
      };
      entry.byKind[row.kind] += row.total;
      entry.total += row.total;
      byRoute.set(row.routeId, entry);
    }
    return [...byRoute.values()].sort(
      (a, b) => b.total - a.total || a.route.name.localeCompare(b.route.name, 'es'),
    );
  }

  /** Trip packs: sold and used in the range, owed and lost (ADR-028). */
  private async tripPacks(range: ReportRange): Promise<TripPackMetrics> {
    const db = this.database.db;
    const sold = await db
      .select({
        currency: tripPacks.currency,
        packs: sql<number>`count(*)::int`,
        trips: sql<number>`coalesce(sum(${tripPacks.trips}), 0)::int`,
        amount: money(sql`sum(${tripPacks.price})`),
      })
      .from(tripPacks)
      .where(and(gte(tripPacks.activatedAt, range.start), lt(tripPacks.activatedAt, range.end)))
      .groupBy(tripPacks.currency);
    const used = await db
      .select({
        currency: settlementEntries.currency,
        trips: sql<number>`coalesce(sum(${settlementEntries.seats}), 0)::int`,
        fares: money(sql`sum(${settlementEntries.gross})`),
      })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(
        and(
          // Trips paid with a pack, not the fees of rides cancelled late.
          ne(settlementEntries.kind, 'ride_cancellation_fee'),
          or(isNotNull(bookings.tripPackId), isNotNull(taxiRides.tripPackId)),
          gte(settlementEntries.createdAt, range.start),
          lt(settlementEntries.createdAt, range.end),
        ),
      )
      .groupBy(settlementEntries.currency);
    const outstanding = await db
      .select({
        currency: tripPacks.currency,
        trips: sql<number>`coalesce(sum(${tripPacks.remaining}), 0)::int`,
        value: money(sql`sum(${tripPacks.remaining} * ${tripPacks.unitPrice})`),
      })
      .from(tripPacks)
      .where(and(eq(tripPacks.status, 'active'), gt(tripPacks.expiresAt, sql`now()`)))
      .groupBy(tripPacks.currency);
    // Packs past their expiry count as expired even before the lazy sweep marks them.
    const expired = await db
      .select({
        currency: tripPacks.currency,
        trips: sql<number>`coalesce(sum(${tripPacks.remaining}), 0)::int`,
        value: money(sql`sum(${tripPacks.remaining} * ${tripPacks.unitPrice})`),
      })
      .from(tripPacks)
      .where(
        and(
          inArray(tripPacks.status, ['active', 'expired']),
          gte(tripPacks.expiresAt, range.start),
          lt(tripPacks.expiresAt, range.end),
          lte(tripPacks.expiresAt, sql`now()`),
        ),
      )
      .groupBy(tripPacks.currency);
    return {
      sold: byCurrency(sold),
      used: byCurrency(used),
      outstanding: byCurrency(outstanding),
      expired: byCurrency(expired),
    };
  }

  /** The whole platform in a range, for platform admins. */
  async platform(range: ReportRange): Promise<PlatformMetrics> {
    const db = this.database.db;
    const sales = await db
      .select(salesColumns)
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(
        and(
          notPassThrough,
          gte(settlementEntries.createdAt, range.start),
          lt(settlementEntries.createdAt, range.end),
        ),
      )
      .groupBy(settlementEntries.currency);
    const platformWhere = and(
      notPassThrough,
      gte(settlementEntries.createdAt, range.start),
      lt(settlementEntries.createdAt, range.end),
    );
    const zone = sql.raw(`'${NETWORK_TIME_ZONE}'`);
    const dayOf = (column: AnyColumn) =>
      sql<string>`to_char(${column} at time zone ${zone}, 'YYYY-MM-DD')`;
    const salesDay = dayOf(settlementEntries.createdAt);
    const salesByDay = await db
      .select({ ...salesColumns, date: salesDay })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .where(
        and(
          notPassThrough,
          gte(settlementEntries.createdAt, range.start),
          lt(settlementEntries.createdAt, range.end),
        ),
      )
      .groupBy(salesDay, settlementEntries.currency)
      .orderBy(asc(salesDay));
    const operatorName = sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`;
    const salesByOrganization = await db
      .select({ ...salesColumns, organization: { id: organizations.id, name: operatorName } })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .innerJoin(organizations, eq(organizations.id, settlementEntries.organizationId))
      .where(
        and(
          notPassThrough,
          gte(settlementEntries.createdAt, range.start),
          lt(settlementEntries.createdAt, range.end),
        ),
      )
      .groupBy(organizations.id, operatorName, settlementEntries.currency)
      .orderBy(desc(sql`sum(${settlementEntries.gross})`));
    const signupDay = dayOf(users.createdAt);
    const signups = await db
      .select({ date: signupDay, n: sql<number>`count(*)::int` })
      .from(users)
      .where(
        and(
          eq(users.guest, false),
          gte(users.createdAt, range.start),
          lt(users.createdAt, range.end),
        ),
      )
      .groupBy(signupDay);
    const rideDay = dayOf(taxiRides.createdAt);
    const rideDays = await db
      .select({ date: rideDay, n: sql<number>`count(*)::int` })
      .from(taxiRides)
      .where(and(gte(taxiRides.createdAt, range.start), lt(taxiRides.createdAt, range.end)))
      .groupBy(rideDay);
    const activity = new Map<string, { date: string; newUsers: number; taxiRides: number }>();
    const entry = (date: string) => {
      const found = activity.get(date) ?? { date, newUsers: 0, taxiRides: 0 };
      activity.set(date, found);
      return found;
    };
    for (const s of signups) entry(s.date).newUsers = s.n;
    for (const r of rideDays) entry(r.date).taxiRides = r.n;
    const refundsSent = await db
      .select({
        currency: payments.currency,
        count: sql<number>`count(*)::int`,
        amount: money(
          sql`sum(coalesce(${payments.refundAmount}, ${payments.receivedAmount}, ${payments.amount}))`,
        ),
      })
      .from(payments)
      .where(
        and(
          eq(payments.status, 'refunded'),
          gte(payments.refundedAt, range.start),
          lt(payments.refundedAt, range.end),
        ),
      )
      .groupBy(payments.currency)
      .orderBy(asc(payments.currency));
    const [pending] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(payments)
      .where(eq(payments.status, 'refund_due'));
    const active = await db
      .select({ type: organizations.type, n: sql<number>`count(*)::int` })
      .from(organizations)
      .where(eq(organizations.status, 'active'))
      .groupBy(organizations.type);
    const [taxi] = await db
      .select({
        requested: sql<number>`count(*)::int`,
        completed: sql<number>`(count(*) filter (where ${taxiRides.status} = 'completed'))::int`,
        cancelledOrExpired: sql<number>`(count(*) filter (where ${taxiRides.status} in ('cancelled', 'expired')))::int`,
      })
      .from(taxiRides)
      .where(and(gte(taxiRides.createdAt, range.start), lt(taxiRides.createdAt, range.end)));
    const activeOf = (type: string) => active.find((a) => a.type === type)?.n ?? 0;
    return {
      from: range.from,
      to: range.to,
      sales: byCurrency(sales as SalesFigures[]),
      reference: await this.reference(platformWhere),
      byMethod: await this.byMethod(platformWhere),
      rideCash: await this.rideCash(range),
      salesByDay: salesByDay as PlatformMetrics['salesByDay'],
      salesByOrganization: CURRENCIES.flatMap((currency) =>
        (salesByOrganization as PlatformMetrics['salesByOrganization'])
          .filter((s) => s.currency === currency)
          .slice(0, 10),
      ),
      activityByDay: [...activity.values()].sort((a, b) => a.date.localeCompare(b.date)),
      refundsSent,
      refundsPending: pending?.n ?? 0,
      // Same rows as the daily series, so the total always equals their sum (even while others sign up).
      newUsers: signups.reduce((total, s) => total + s.n, 0),
      activeOrganizations: Object.fromEntries(
        ORGANIZATION_TYPES.map((type) => [type, activeOf(type)]),
      ) as Record<OrganizationType, number>,
      taxiRides: taxi ?? { requested: 0, completed: 0, cancelledOrExpired: 0 },
      tripPacks: await this.tripPacks(range),
      problemReports: await this.problemReports(range),
    };
  }

  /** Passengers' problem reports (ADR-059): opened in the range, open now, and by company. */
  private async problemReports(range: ReportRange): Promise<ProblemReportMetrics> {
    const db = this.database.db;
    const [{ open } = { open: 0 }] = await db
      .select({ open: count() })
      .from(problemReports)
      .where(eq(problemReports.status, 'open'));
    const rows = await db
      .select({
        id: organizations.id,
        name: organizations.legalName,
        tradeName: organizations.tradeName,
        opened: count(),
        open: sql<number>`count(*) filter (where ${problemReports.status} = 'open')`.mapWith(
          Number,
        ),
      })
      .from(problemReports)
      .innerJoin(organizations, eq(organizations.id, problemReports.organizationId))
      .where(
        and(gte(problemReports.createdAt, range.start), lt(problemReports.createdAt, range.end)),
      )
      .groupBy(organizations.id, organizations.legalName, organizations.tradeName)
      .orderBy(desc(count()))
      .limit(10);
    // The whole range, not just the ten companies listed.
    const [{ opened } = { opened: 0 }] = await db
      .select({ opened: count() })
      .from(problemReports)
      .where(
        and(gte(problemReports.createdAt, range.start), lt(problemReports.createdAt, range.end)),
      );
    return {
      opened,
      open,
      byOrganization: rows.map((r) => ({
        organization: { id: r.id, name: r.tradeName ?? r.name },
        opened: r.opened,
        open: r.open,
      })),
    };
  }
}
