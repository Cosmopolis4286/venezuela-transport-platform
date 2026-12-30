import type { HistoryPageQuery } from '../../common/pagination.dto.js';
import { applyDueSettings } from './scheduled-settings.js';
import { splitByPartner } from './partner-split.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { listSettingChanges, recordSettingChanges } from './settings-history.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  TRANSPORT_MODE_LABELS,
  toNetworkIso,
  CURRENCIES,
  formatPaymentAmount,
  NETWORK_UTC_OFFSET,
  todayInVenezuela,
  type AdminSettlementSummary,
  type CreatePayoutRequest,
  type Currency,
  type PaymentCollection,
  PAYOUT_ACCOUNT_HOLD_HOURS,
  refundTiersProblem,
  type OrganizationSettlement,
  type PartnerEarnings,
  type Payout,
  type RefundTier,
  type SetOrganizationPolicyRequest,
  type SettingChange,
  type SettingKey,
  type SettlementPolicy,
  type UpdateSettlementPolicyRequest,
  ROUTE_OPERATOR_TYPES,
  type RefundDuePayment,
  type SettlementBalance,
  type SettlementEntry,
  type SettlementMonthSummary,
  SETTLEMENT_ENTRIES_MAX_PAGE,
  type DriverBalance,
  type DriverEarnings,
  type DriverMovement,
  type DriverMovementKind,
  type DriverPayoutAccount,
} from '@vtp/shared-types';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type AnyColumn,
} from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { tourismBookings, tourismDepartures, tourismItems } from '../tourism/tourism.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes, stops } from '../network/network.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { fromScaled, toScaled } from '../payments/money.js';
import { payments } from '../payments/payments.schema.js';
import { collectedBy } from '../payments/payments.service.js';
import { independentCommission, normalizeRate } from './ledger.js';
import { approvalsNeededFor } from './payout-approval-rules.js';
import {
  organizationPolicies,
  driverPayoutAccounts,
  payouts,
  platformSettings,
  settlementEntries,
  type PayoutRow,
} from './settlements.schema.js';

const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

/** Sum of a numeric column as a two-decimal string ("0.00" when there are no rows). */
const total = (column: AnyColumn) => sql<string>`coalesce(sum(${column}), 0)::numeric(14, 2)::text`;

/** Fares the operator received itself (net of its refunds). */
// An independent driver's cash ride (`ride_commission`, ADR-045) is the driver's, not the line's.
const collectedTotal = sql<string>`coalesce(sum(${settlementEntries.gross}) filter (where ${settlementEntries.collectedBy} = 'operator' and ${settlementEntries.payee} = 'organization'), 0)::numeric(14, 2)::text`;
const paidOutTotal = sql<string>`coalesce(sum(${payouts.amount}) filter (where ${payouts.direction} = 'to_operator' and ${payouts.driverUserId} is null), 0)::numeric(14, 2)::text`;
const receivedTotal = sql<string>`coalesce(sum(${payouts.amount}) filter (where ${payouts.direction} = 'from_operator' and ${payouts.driverUserId} is null), 0)::numeric(14, 2)::text`;
/** What the organization itself earned; fares of routes paid to drivers are theirs (ADR-030). */
const earnedTotal = sql<string>`coalesce(sum(${settlementEntries.earned}) filter (where ${settlementEntries.payee} = 'organization'), 0)::numeric(14, 2)::text`;
const forDriversTotal = sql<string>`coalesce(sum(${settlementEntries.earned}) filter (where ${settlementEntries.payee} = 'driver'), 0)::numeric(14, 2)::text`;
const fullName = sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`;

const organizationColumns = {
  id: organizations.id,
  type: organizations.type,
  name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
};

interface Totals {
  organizationId: string;
  currency: Currency;
  gross?: string;
  commission?: string;
  earned?: string;
  collected?: string;
  paidOut?: string;
  received?: string;
  forDrivers?: string;
}

@Injectable()
export class SettlementsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- Operators ------------------------------------------------------------------------------

  async settlement(organizationId: string): Promise<OrganizationSettlement> {
    const [summary] = await this.summaries([organizationId]);
    return summary!;
  }

  /**
   * What one month's entries add up to per currency, computed by the database so the page can show
   * the totals while the list below it pages through the entries (USD first).
   */
  async monthSummary(organizationId: string, month?: string): Promise<SettlementMonthSummary[]> {
    const [from, to] = monthRange(month ?? todayInVenezuela().slice(0, 7));
    const rows = await this.database.db
      .select({
        currency: settlementEntries.currency,
        sales: sql<number>`count(*) filter (where ${settlementEntries.kind} = 'booking')::int`,
        gross: total(settlementEntries.gross),
        commission: total(settlementEntries.commission),
        earned: total(settlementEntries.earned),
      })
      .from(settlementEntries)
      .where(
        and(
          eq(settlementEntries.organizationId, organizationId),
          gte(settlementEntries.createdAt, from),
          lt(settlementEntries.createdAt, to),
        ),
      )
      .groupBy(settlementEntries.currency);
    return rows.sort((a, b) => Number(b.currency === 'USD') - Number(a.currency === 'USD'));
  }

  /**
   * Paid bookings of one Venezuelan calendar month (`YYYY-MM`, the current one by default), newest
   * first, `limit` (100 at most, and by default) at a time after skipping `offset`.
   */
  async entries(
    organizationId: string,
    month?: string,
    page: { limit?: number; offset?: number } = {},
  ): Promise<SettlementEntry[]> {
    const [from, to] = monthRange(month ?? todayInVenezuela().slice(0, 7));
    const rows = await this.database.db
      .select({
        entry: settlementEntries,
        bookingCode: bookings.code,
        route: { id: routes.id, name: routes.name },
        serviceDate: trips.serviceDate,
      })
      .from(settlementEntries)
      .leftJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .leftJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(routes, eq(routes.id, trips.routeId))
      .where(
        and(
          eq(settlementEntries.organizationId, organizationId),
          gte(settlementEntries.createdAt, from),
          lt(settlementEntries.createdAt, to),
        ),
      )
      // `id` breaks ties so entries written together never swap places between pages.
      .orderBy(desc(settlementEntries.createdAt), desc(settlementEntries.id))
      .limit(page.limit ?? SETTLEMENT_ENTRIES_MAX_PAGE)
      .offset(page.offset ?? 0);
    // Taxi and motorcycle rides paid with a pack (ADR-028): described by their stretch.
    const rideIds = rows.flatMap((r) => (r.entry.taxiRideId ? [r.entry.taxiRideId] : []));
    const rides = rideIds.length
      ? await this.database.db
          .select({
            id: taxiRides.id,
            mode: taxiRides.mode,
            from: taxiRides.fromStopId,
            to: taxiRides.toStopId,
            at: taxiRides.completedAt,
          })
          .from(taxiRides)
          .where(inArray(taxiRides.id, rideIds))
      : [];
    const stopIds = rides.flatMap((r) => [r.from!, r.to!]);
    const stopNames = stopIds.length
      ? await this.database.db
          .select({ id: stops.id, city: stops.city })
          .from(stops)
          .where(inArray(stops.id, stopIds))
      : [];
    const city = (id: string | null) => stopNames.find((s) => s.id === id)?.city ?? '?';
    return rows.map(({ entry, ...rest }) => {
      const ride = rides.find((r) => r.id === entry.taxiRideId);
      return {
        id: entry.id,
        bookingId: entry.bookingId,
        taxiRideId: entry.taxiRideId,
        kind: entry.kind,
        collectedBy: entry.collectedBy,
        bookingCode:
          rest.bookingCode ?? `TAXI-${(entry.taxiRideId ?? '').slice(0, 6).toUpperCase()}`,
        route: rest.route ?? {
          id: '',
          name: ride
            ? `${TRANSPORT_MODE_LABELS[ride.mode]} · ${city(ride.from)} → ${city(ride.to)}`
            : '',
        },
        serviceDate: rest.serviceDate ?? toNetworkIso(ride?.at ?? entry.createdAt).slice(0, 10),
        seats: entry.seats,
        currency: entry.currency,
        gross: entry.gross,
        commissionRate: entry.commissionRate,
        commission: entry.commission,
        earned: entry.earned,
        paymentMethod: entry.paymentMethod,
        vesPerUsd: entry.vesPerUsd,
        createdAt: entry.createdAt.toISOString(),
      };
    });
  }

  /**
   * What the line earned in a month split by the partner (socio) who owns the unit that ran each
   * trip (ADR-209). Only what the organization earns: what goes to drivers is left out. The unit
   * is the one on the trip now, so reassigning a trip moves its entries.
   */
  async partnerEarnings(organizationId: string, month?: string): Promise<PartnerEarnings[]> {
    const [from, to] = monthRange(month ?? todayInVenezuela().slice(0, 7));
    const rows = await this.database.db
      .select({
        currency: settlementEntries.currency,
        seats: settlementEntries.seats,
        gross: settlementEntries.gross,
        commission: settlementEntries.commission,
        earned: settlementEntries.earned,
        plate: vehicles.plate,
        partnerName: vehicles.partnerName,
      })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .where(
        and(
          eq(settlementEntries.organizationId, organizationId),
          eq(settlementEntries.payee, 'organization'),
          gte(settlementEntries.createdAt, from),
          lt(settlementEntries.createdAt, to),
        ),
      );
    return splitByPartner(rows);
  }

  /** Newest first, 100 per page; `before` is the `createdAt` of the last payout already shown. */
  async payouts(organizationId: string, page: HistoryPageQuery = {}): Promise<Payout[]> {
    const rows = await this.database.db
      .select({ payout: payouts, driverName: fullName })
      .from(payouts)
      .leftJoin(users, eq(users.id, payouts.driverUserId))
      .where(
        and(
          eq(payouts.organizationId, organizationId),
          page.before ? lt(payouts.createdAt, new Date(page.before)) : undefined,
        ),
      )
      .orderBy(desc(payouts.createdAt))
      .limit(page.limit ?? 100);
    return rows.map(({ payout, driverName }) => toPayout(payout, driverName));
  }

  private async payoutById(organizationId: string, payoutId: string): Promise<Payout> {
    const [row] = await this.database.db
      .select({ payout: payouts, driverName: fullName })
      .from(payouts)
      .leftJoin(users, eq(users.id, payouts.driverUserId))
      .where(and(eq(payouts.organizationId, organizationId), eq(payouts.id, payoutId)))
      .limit(1);
    return toPayout(row!.payout, row!.driverName);
  }

  // --- Drivers (ADR-030) ----------------------------------------------------------------------

  /**
   * What each driver earned on routes paid to drivers, per organization and currency, minus what
   * the platform paid them. Sales on trips with no driver yet appear with `driver: null`.
   */
  async driverBalances(
    organizationIds: string[],
    db: Pick<DatabaseService['db'], 'select'> = this.database.db,
    driverUserId?: string,
  ): Promise<Map<string, DriverBalance[]>> {
    const result = new Map<string, DriverBalance[]>();
    if (!organizationIds.length && !driverUserId) return result;
    // The trip's driver, or on an open ticket the driver who validated it (ADR-032).
    const driver = sql<
      string | null
    >`coalesce(${bookings.boardingDriverUserId}, ${trips.driverUserId})`;
    const scope = driverUserId
      ? sql`${driver} = ${driverUserId}`
      : inArray(settlementEntries.organizationId, organizationIds);
    const earned = await db
      .select({
        organizationId: settlementEntries.organizationId,
        driverId: driver,
        currency: settlementEntries.currency,
        earned: total(settlementEntries.earned),
      })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(and(eq(settlementEntries.payee, 'driver'), scope))
      .groupBy(settlementEntries.organizationId, driver, settlementEntries.currency);
    // Taxi and motorcycle rides paid to their driver: pack rides of independent drivers (ADR-039).
    const rideDriver = sql<string | null>`${taxiRides.driverUserId}`;
    earned.push(
      ...(await db
        .select({
          organizationId: settlementEntries.organizationId,
          driverId: rideDriver,
          currency: settlementEntries.currency,
          earned: total(settlementEntries.earned),
        })
        .from(settlementEntries)
        .innerJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
        .where(
          and(
            eq(settlementEntries.payee, 'driver'),
            driverUserId
              ? eq(taxiRides.driverUserId, driverUserId)
              : inArray(settlementEntries.organizationId, organizationIds),
          ),
        )
        .groupBy(
          settlementEntries.organizationId,
          taxiRides.driverUserId,
          settlementEntries.currency,
        )),
    );
    const paid = await db
      .select({
        organizationId: payouts.organizationId,
        driverId: payouts.driverUserId,
        currency: payouts.currency,
        paidOut: sql<string>`coalesce(sum(${payouts.amount}) filter (where ${payouts.direction} = 'to_operator'), 0)::numeric(14, 2)::text`,
        // What the driver paid the platform for the commissions they owed (ADR-045).
        collected: sql<string>`coalesce(sum(${payouts.amount}) filter (where ${payouts.direction} = 'from_operator'), 0)::numeric(14, 2)::text`,
        pending: sql<string>`coalesce(sum(${payouts.amount}) filter (where ${payouts.direction} = 'to_operator' and ${payouts.status} = 'pending'), 0)::numeric(14, 2)::text`,
      })
      .from(payouts)
      .where(
        and(
          isNull(payouts.voidedAt),
          driverUserId
            ? eq(payouts.driverUserId, driverUserId)
            : and(
                inArray(payouts.organizationId, organizationIds),
                sql`${payouts.driverUserId} is not null`,
              ),
        ),
      )
      .groupBy(payouts.organizationId, payouts.driverUserId, payouts.currency);
    const driverIds = [
      ...new Set([...earned, ...paid].map((r) => r.driverId).filter((id): id is string => !!id)),
    ];
    const people = driverIds.length
      ? await db
          .select({ id: users.id, name: fullName, account: driverPayoutAccounts })
          .from(users)
          .leftJoin(driverPayoutAccounts, eq(driverPayoutAccounts.userId, users.id))
          .where(inArray(users.id, driverIds))
      : [];
    const keyOf = (r: { organizationId: string; driverId: string | null; currency: Currency }) =>
      `${r.organizationId}|${r.driverId ?? ''}|${r.currency}`;
    const rows = new Map<
      string,
      {
        organizationId: string;
        driverId: string | null;
        currency: Currency;
        earned: string;
        paidOut: string;
        collected: string;
        pending: string;
      }
    >();
    for (const r of earned) {
      // A pack ride and a cash ride of the same driver both land on one row.
      const current = rows.get(keyOf(r));
      rows.set(keyOf(r), {
        ...r,
        earned: fromScaled(toScaled(current?.earned ?? '0.00', 2) + toScaled(r.earned, 2), 2),
        paidOut: '0.00',
        collected: '0.00',
        pending: '0.00',
      });
    }
    for (const r of paid) {
      const current = rows.get(keyOf(r));
      rows.set(keyOf(r), { ...r, earned: current?.earned ?? '0.00' });
    }
    for (const r of rows.values()) {
      const person = people.find((p) => p.id === r.driverId);
      const balance: DriverBalance = {
        driver: r.driverId ? { id: r.driverId, name: person?.name || '—' } : null,
        currency: r.currency,
        earned: r.earned,
        paidOut: r.paidOut,
        collected: r.collected,
        pending: r.pending,
        balance: fromScaled(
          toScaled(r.earned, 2) - toScaled(r.paidOut, 2) + toScaled(r.collected, 2),
          2,
        ),
        payoutAccount: person?.account ? toPayoutAccount(person.account) : null,
      };
      result.set(r.organizationId, [...(result.get(r.organizationId) ?? []), balance]);
    }
    for (const list of result.values()) {
      list.sort((a, b) => (a.driver?.name ?? '~').localeCompare(b.driver?.name ?? '~', 'es'));
    }
    return result;
  }

  /** `GET /me/earnings`: the signed-in driver's balances with each organization. */
  async driverEarnings(userId: string): Promise<DriverEarnings> {
    const byOrganization = await this.driverBalances([], this.database.db, userId);
    const ids = [...byOrganization.keys()];
    const names = ids.length
      ? await this.database.db
          .select({
            id: organizations.id,
            name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
          })
          .from(organizations)
          .where(inArray(organizations.id, ids))
      : [];
    const [account] = await this.database.db
      .select()
      .from(driverPayoutAccounts)
      .where(eq(driverPayoutAccounts.userId, userId));
    return {
      balances: [...byOrganization.entries()].flatMap(([organizationId, list]) =>
        list.map(({ driver: _driver, payoutAccount: _account, ...rest }) => ({
          ...rest,
          organization: {
            id: organizationId,
            name: names.find((n) => n.id === organizationId)?.name ?? '—',
          },
        })),
      ),
      payoutAccount: account ? toPayoutAccount(account) : null,
      // Independent drivers (ADR-045): the commission on their rides.
      commission: (
        await this.database.db
          .select({ id: memberships.organizationId })
          .from(memberships)
          .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
          .where(and(eq(memberships.userId, userId), eq(organizations.operatedByPlatform, true)))
          .limit(1)
      ).length
        ? await independentCommission(this.database.db)
        : null,
    };
  }

  /**
   * `GET /me/earnings/history`: what moved the driver's balance, newest first (ADR-395). Sales,
   * cancellations and commissions come from the ledger entries of their trips and rides; payouts
   * from the payouts to them, and commissions they paid from the ones they sent.
   */
  async driverHistory(userId: string, page: HistoryPageQuery = {}): Promise<DriverMovement[]> {
    const limit = page.limit ?? 30;
    const before = page.before ? new Date(page.before) : null;
    const orgName = sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`;
    const driver = sql`coalesce(${bookings.boardingDriverUserId}, ${trips.driverUserId})`;
    const entryFields = {
      id: settlementEntries.id,
      kind: settlementEntries.kind,
      at: settlementEntries.createdAt,
      currency: settlementEntries.currency,
      amount: settlementEntries.earned,
      organizationId: settlementEntries.organizationId,
      organizationName: orgName,
    };
    const when = before ? lt(settlementEntries.createdAt, before) : undefined;
    const sales = await this.database.db
      .select({ ...entryFields, reference: bookings.code })
      .from(settlementEntries)
      .innerJoin(bookings, eq(bookings.id, settlementEntries.bookingId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(organizations, eq(organizations.id, settlementEntries.organizationId))
      .where(and(eq(settlementEntries.payee, 'driver'), sql`${driver} = ${userId}`, when))
      .orderBy(desc(settlementEntries.createdAt))
      .limit(limit);
    const rides = await this.database.db
      .select(entryFields)
      .from(settlementEntries)
      .innerJoin(taxiRides, eq(taxiRides.id, settlementEntries.taxiRideId))
      .innerJoin(organizations, eq(organizations.id, settlementEntries.organizationId))
      .where(and(eq(settlementEntries.payee, 'driver'), eq(taxiRides.driverUserId, userId), when))
      .orderBy(desc(settlementEntries.createdAt))
      .limit(limit);
    const transfers = await this.database.db
      .select({
        id: payouts.id,
        direction: payouts.direction,
        at: payouts.createdAt,
        currency: payouts.currency,
        amount: payouts.amount,
        reference: payouts.reference,
        status: payouts.status,
        organizationId: payouts.organizationId,
        organizationName: orgName,
      })
      .from(payouts)
      .innerJoin(organizations, eq(organizations.id, payouts.organizationId))
      .where(
        and(
          eq(payouts.driverUserId, userId),
          isNull(payouts.voidedAt),
          before ? lt(payouts.createdAt, before) : undefined,
        ),
      )
      .orderBy(desc(payouts.createdAt))
      .limit(limit);
    const entryKind = (kind: string, isRide: boolean): DriverMovementKind =>
      kind === 'cancellation'
        ? 'cancellation'
        : kind === 'ride_cancellation_fee'
          ? 'ride_fee'
          : kind === 'ride_commission'
            ? 'commission'
            : kind === 'ride_driver_penalty'
              ? 'penalty'
              : isRide
                ? 'ride'
                : 'trip';
    const movements: DriverMovement[] = [
      ...sales.map((r) => ({ ...r, isRide: false })),
      ...rides.map((r) => ({ ...r, reference: null, isRide: true })),
    ].map((r) => ({
      id: r.id,
      kind: entryKind(r.kind, r.isRide),
      at: r.at.toISOString(),
      currency: r.currency,
      amount: r.amount,
      organization: { id: r.organizationId, name: r.organizationName },
      reference: r.reference,
      status: null,
    }));
    for (const r of transfers) {
      movements.push({
        id: r.id,
        kind: r.direction === 'to_operator' ? 'payout' : 'debt_payment',
        at: r.at.toISOString(),
        currency: r.currency,
        amount: r.amount,
        organization: { id: r.organizationId, name: r.organizationName },
        reference: r.reference,
        status: r.direction === 'to_operator' ? r.status : null,
      });
    }
    return movements.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }

  async setPayoutAccount(
    userId: string,
    input: DriverPayoutAccount,
    meta: RequestMeta,
  ): Promise<DriverPayoutAccount> {
    const values = {
      method: input.method,
      bank: input.bank.trim(),
      account: input.account.trim(),
      holderId: input.holderId.trim().toUpperCase(),
      holderName: input.holderName.trim(),
    };
    const [current] = await this.database.db
      .select()
      .from(driverPayoutAccounts)
      .where(eq(driverPayoutAccounts.userId, userId));
    // Saving the same data again changes nothing: no new hold, no notice.
    if (
      current &&
      current.method === values.method &&
      current.bank === values.bank &&
      current.account === values.account &&
      current.holderId === values.holderId &&
      current.holderName === values.holderName
    ) {
      return toPayoutAccount(current);
    }
    const [row] = await this.database.db
      .insert(driverPayoutAccounts)
      .values({ userId, ...values })
      .onConflictDoUpdate({
        target: driverPayoutAccounts.userId,
        set: { ...values, updatedAt: new Date() },
      })
      .returning();
    await this.audit.record({
      action: 'settlement.payout_account_set',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ip: meta.ip,
      metadata: { method: values.method, replaced: Boolean(current) },
    });
    // Whoever has the session is not necessarily the owner: the driver hears about it, and the
    // first payment to this account waits (ADR-207).
    this.notifications.send({
      kind: 'safety_alert',
      userIds: [userId],
      app: 'transport',
      email: true,
      text: (m) => m.payoutAccountChanged(PAYOUT_ACCOUNT_HOLD_HOURS),
    });
    return toPayoutAccount(row!);
  }

  // --- Platform staff -------------------------------------------------------------------------

  /** Active bus companies, plus any operator with earnings or payouts, by name. */
  async adminSummaries(): Promise<AdminSettlementSummary[]> {
    const withMoney = this.database.db
      .selectDistinct({ id: settlementEntries.organizationId })
      .from(settlementEntries)
      .union(this.database.db.selectDistinct({ id: payouts.organizationId }).from(payouts));
    const orgs = await this.database.db
      .select(organizationColumns)
      .from(organizations)
      .where(
        or(
          and(
            eq(organizations.status, 'active'),
            inArray(organizations.type, [...ROUTE_OPERATOR_TYPES]),
          ),
          inArray(organizations.id, withMoney),
        ),
      );
    const summaries = await this.summaries(orgs.map((o) => o.id));
    return orgs
      .map((organization, i) => ({ ...summaries[i]!, organization }))
      .sort((a, b) => a.organization.name.localeCompare(b.organization.name, 'es'));
  }

  async adminSummary(organizationId: string): Promise<AdminSettlementSummary> {
    const [organization] = await this.database.db
      .select(organizationColumns)
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (!organization) throw notFound('Organization not found');
    return { ...(await this.settlement(organizationId)), organization };
  }

  /** The commission and refund history, newest first (ADR-066). */
  settingsHistory(
    filter: {
      organizationId?: string;
      platformOnly?: boolean;
      key?: SettingKey;
    },
    page: HistoryPageQuery = {},
  ): Promise<SettingChange[]> {
    return listSettingChanges(this.database.db, {
      ...filter,
      before: page.before ? new Date(page.before) : undefined,
      limit: page.limit ?? 50,
    });
  }

  async platformPolicy(): Promise<SettlementPolicy> {
    await applyDueSettings(this.database.db);
    const [row] = await this.database.db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    if (!row) throw new Error('platform_settings has no row: run the migrations');
    return {
      commissionRate: row.commissionRate,
      refundTiers: row.refundTiers,
      suburbanRefundTiers: row.suburbanRefundTiers,
      rideCancellation: {
        freeMinutes: row.rideFreeCancelMinutes,
        feePercent: row.rideCancelFeePercent,
      },
    };
  }

  /** The defaults for every operator without its own values. Applies from now on. */
  async setPlatformPolicy(
    input: UpdateSettlementPolicyRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<SettlementPolicy> {
    const refundTiers = checkTiers(input.refundTiers);
    const suburbanRefundTiers = input.suburbanRefundTiers
      ? checkTiers(input.suburbanRefundTiers)
      : undefined;
    const commissionRate = normalizeRate(input.commissionRate);
    await this.database.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(platformSettings)
        .where(eq(platformSettings.id, 1))
        .for('update');
      if (!before) throw new Error('platform_settings has no row: run the migrations');
      await tx
        .update(platformSettings)
        .set({
          commissionRate,
          refundTiers,
          ...(suburbanRefundTiers ? { suburbanRefundTiers } : {}),
          ...(input.rideCancellation
            ? {
                rideFreeCancelMinutes: input.rideCancellation.freeMinutes,
                rideCancelFeePercent: input.rideCancellation.feePercent,
              }
            : {}),
          updatedByUserId: auth.user.id,
          updatedAt: new Date(),
        })
        .where(eq(platformSettings.id, 1));
      await recordSettingChanges(tx, {
        userId: auth.user.id,
        reason: input.reason,
        changes: [
          { key: 'commission_rate', from: before.commissionRate, to: commissionRate },
          { key: 'refund_tiers', from: before.refundTiers, to: refundTiers },
          ...(suburbanRefundTiers
            ? [
                {
                  key: 'suburban_refund_tiers' as const,
                  from: before.suburbanRefundTiers,
                  to: suburbanRefundTiers,
                },
              ]
            : []),
          ...(input.rideCancellation
            ? [
                {
                  key: 'ride_cancellation' as const,
                  from: {
                    freeMinutes: before.rideFreeCancelMinutes,
                    feePercent: before.rideCancelFeePercent,
                  },
                  to: input.rideCancellation,
                },
              ]
            : []),
        ],
      });
    });
    await this.audit.record({
      action: 'settlement.platform_policy_set',
      actorUserId: auth.user.id,
      ip: meta.ip,
      metadata: {
        commissionRate,
        refundTiers,
        suburbanRefundTiers,
        rideCancellation: input.rideCancellation,
      },
    });
    return this.platformPolicy();
  }

  /** An operator's own commission and refund tiers; null fields use the platform's. */
  async setOrganizationPolicy(
    organizationId: string,
    input: SetOrganizationPolicyRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<OrganizationSettlement> {
    await this.requireOrganization(organizationId);
    const commissionRate =
      input.commissionRate === null ? null : normalizeRate(input.commissionRate);
    const refundTiers = input.refundTiers === null ? null : checkTiers(input.refundTiers);
    const { collection, acceptsTripPacks } = await this.database.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(organizationPolicies)
        .where(eq(organizationPolicies.organizationId, organizationId));
      // Stored only when the operator collects; null means the platform does.
      const collection: PaymentCollection | null =
        input.paymentCollection === undefined
          ? (current?.paymentCollection ?? null)
          : input.paymentCollection === 'operator'
            ? 'operator'
            : null;
      const acceptsTripPacks = input.acceptsTripPacks ?? current?.acceptsTripPacks ?? false;
      if (
        commissionRate === null &&
        refundTiers === null &&
        collection === null &&
        !acceptsTripPacks
      ) {
        await tx
          .delete(organizationPolicies)
          .where(eq(organizationPolicies.organizationId, organizationId));
      } else {
        const values = {
          commissionRate,
          refundTiers,
          paymentCollection: collection,
          acceptsTripPacks,
          updatedByUserId: auth.user.id,
        };
        await tx
          .insert(organizationPolicies)
          .values({ organizationId, ...values })
          .onConflictDoUpdate({
            target: organizationPolicies.organizationId,
            set: { ...values, updatedAt: new Date() },
          });
      }
      await recordSettingChanges(tx, {
        organizationId,
        userId: auth.user.id,
        reason: input.reason,
        changes: [
          { key: 'commission_rate', from: current?.commissionRate, to: commissionRate },
          { key: 'refund_tiers', from: current?.refundTiers, to: refundTiers },
          { key: 'payment_collection', from: current?.paymentCollection, to: collection },
          {
            key: 'accepts_trip_packs',
            from: current?.acceptsTripPacks ?? false,
            to: acceptsTripPacks,
          },
        ],
      });
      return { collection, acceptsTripPacks };
    });
    await this.audit.record({
      action: 'settlement.organization_policy_set',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: {
        commissionRate,
        refundTiers,
        paymentCollection: collection ?? 'platform',
        acceptsTripPacks,
      },
    });
    return this.settlement(organizationId);
  }

  /**
   * Records money sent to an operator (never more than what it is owed in that currency), or
   * received from one that collects itself (never more than what it owes).
   */
  async createPayout(
    organizationId: string,
    input: CreatePayoutRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Payout> {
    if (toScaled(input.amount, 2) <= 0n) throw invalid('The amount must be greater than zero');
    const payout = await this.database.db.transaction(async (tx) => {
      // One payout at a time per operator, so two cannot both spend the same balance.
      const [organization] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for('update');
      if (!organization) throw notFound('Organization not found');
      const direction = input.direction ?? 'to_operator';
      if (await payoutReferenceUsed(tx, input.reference, input.method)) {
        throw ApiException.conflict('This bank reference was already recorded in another payout');
      }
      // A big payout to a company needs another finance person to approve it (ADR-211); it counts
      // meanwhile. A collection from a driver or company is money coming in, checked in the bank.
      const approvalsNeeded =
        direction === 'to_operator'
          ? await approvalsNeededFor(tx, input.currency, input.amount)
          : 0;
      if (input.driverUserId) {
        const [owed] = (await this.driverBalances([organizationId], tx))
          .get(organizationId)
          ?.filter((d) => d.driver?.id === input.driverUserId && d.currency === input.currency) ?? [
          undefined,
        ];
        // `from_operator`: the driver paid the commissions they owed (ADR-045), never more.
        if (direction === 'from_operator') {
          if (!owed || toScaled(input.amount, 2) > -toScaled(owed.balance, 2)) {
            throw ApiException.conflict(
              'The amount is larger than what this driver owes in this currency',
              'COLLECTION_EXCEEDS_DEBT',
            );
          }
        } else if (!owed || toScaled(input.amount, 2) > toScaled(owed.balance, 2)) {
          throw ApiException.conflict(
            'The payout is larger than what this driver is owed in this currency',
            'PAYOUT_EXCEEDS_BALANCE',
          );
        }
        const [row] = await tx
          .insert(payouts)
          .values({
            organizationId,
            driverUserId: input.driverUserId,
            direction,
            currency: input.currency,
            amount: fromScaled(toScaled(input.amount, 2), 2),
            method: input.method,
            reference: input.reference.trim(),
            note: input.note?.trim() || null,
            createdByUserId: auth.user.id,
            approvalsNeeded,
          })
          .returning();
        return row!;
      }
      const [ledger] = await tx
        .select({
          earned: earnedTotal,
          collected: collectedTotal,
        })
        .from(settlementEntries)
        .where(
          and(
            eq(settlementEntries.organizationId, organizationId),
            eq(settlementEntries.currency, input.currency),
          ),
        );
      const [moved] = await tx
        .select({ paidOut: paidOutTotal, received: receivedTotal })
        .from(payouts)
        .where(
          and(
            eq(payouts.organizationId, organizationId),
            eq(payouts.currency, input.currency),
            isNull(payouts.voidedAt),
          ),
        );
      const balance = toScaled(
        balanceOf({ ...ledger!, ...moved! } as Totals, input.currency).balance,
        2,
      );
      if (direction === 'to_operator' && toScaled(input.amount, 2) > balance) {
        throw ApiException.conflict(
          'The payout is larger than the balance owed in this currency',
          'PAYOUT_EXCEEDS_BALANCE',
        );
      }
      if (direction === 'from_operator' && toScaled(input.amount, 2) > -balance) {
        throw ApiException.conflict(
          'The amount is larger than what the operator owes in this currency',
          'COLLECTION_EXCEEDS_DEBT',
        );
      }
      const [row] = await tx
        .insert(payouts)
        .values({
          organizationId,
          direction,
          currency: input.currency,
          amount: fromScaled(toScaled(input.amount, 2), 2),
          method: input.method,
          reference: input.reference.trim(),
          note: input.note?.trim() || null,
          createdByUserId: auth.user.id,
          approvalsNeeded,
        })
        .returning();
      return row!;
    });
    await this.audit.record({
      action: 'settlement.payout_created',
      actorUserId: auth.user.id,
      targetType: 'payout',
      targetId: payout.id,
      ip: meta.ip,
      metadata: {
        organizationId,
        direction: payout.direction,
        currency: payout.currency,
        amount: payout.amount,
        method: payout.method,
        ...(payout.driverUserId ? { driverUserId: payout.driverUserId } : {}),
      },
    });
    return await this.payoutById(organizationId, payout.id);
  }

  /**
   * Payments whose money must go back to the payer, oldest first: those the platform received
   * (`collector` null) or those one operator received in its own accounts.
   */
  async refundsDue(collector: string | null): Promise<RefundDuePayment[]> {
    const rows = await this.database.db
      .select({
        payment: payments,
        bookingCode: bookings.code,
        packCode: tripPacks.code,
        tourismCode: tourismBookings.code,
        organization: { id: organizations.id, name: organizationColumns.name },
        payer: {
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          phone: users.phone,
        },
      })
      .from(payments)
      .leftJoin(bookings, eq(bookings.id, payments.bookingId))
      .leftJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(tripPacks, eq(tripPacks.id, payments.tripPackId))
      .leftJoin(tourismBookings, eq(tourismBookings.id, payments.tourismBookingId))
      .leftJoin(tourismDepartures, eq(tourismDepartures.id, tourismBookings.departureId))
      .leftJoin(tourismItems, eq(tourismItems.id, tourismDepartures.itemId))
      .leftJoin(
        organizations,
        eq(
          organizations.id,
          sql`coalesce(${trips.organizationId}, ${tourismItems.organizationId})`,
        ),
      )
      .innerJoin(users, eq(users.id, payments.userId))
      .where(
        and(
          or(
            eq(payments.status, 'refund_due'),
            // A confirmed payment that received more than it asked: send the excess back (ADR-191).
            and(
              eq(payments.status, 'confirmed'),
              isNotNull(payments.excessAmount),
              isNull(payments.excessRefundedAt),
            ),
          ),
          collectedBy(collector),
        ),
      )
      .orderBy(payments.updatedAt);
    return rows.map(({ payment, payer, ...rest }) => ({
      paymentId: payment.id,
      bookingId: payment.bookingId,
      tripPackId: payment.tripPackId,
      tourismBookingId: payment.tourismBookingId,
      bookingCode: rest.bookingCode ?? rest.packCode ?? rest.tourismCode ?? '',
      // Trip packs are the platform's own sales.
      organization: rest.organization?.id ? rest.organization : null,
      payer: {
        name: [payer.firstName, payer.lastName].filter(Boolean).join(' ') || null,
        email: payer.email,
        phone: payer.phone,
      },
      method: payment.method,
      currency: payment.currency,
      amount: payment.amount,
      receivedAmount: payment.receivedAmount,
      refundAmount:
        payment.status === 'confirmed'
          ? payment.excessAmount!
          : (payment.refundAmount ?? payment.receivedAmount ?? payment.amount),
      cancellation: payment.status !== 'confirmed' && payment.refundAmount !== null,
      excess: payment.status === 'confirmed',
      reference: payment.reference,
      providerReference: payment.providerReference,
      createdAt: payment.createdAt.toISOString(),
    }));
  }

  async markRefunded(
    paymentId: string,
    collector: string | null,
    reference: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const normalizedReference = reference.trim();
    if (!normalizedReference) throw invalid('Enter the bank refund reference');
    const comparableReference = normalizedReference.toLowerCase();

    // Serialize the same normalized bank reference. The advisory lock closes the race between
    // concurrent refund requests even before either transaction commits.
    const result = await this.database.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${comparableReference}))`);
      const [duplicate] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(
          sql`lower(btrim(${payments.refundReference})) = ${comparableReference}
            or lower(btrim(${payments.excessRefundReference})) = ${comparableReference}`,
        )
        .limit(1);
      if (duplicate) {
        throw ApiException.conflict('This bank refund reference has already been used');
      }

      // The excess of a confirmed payment goes back without changing the payment's status.
      const [excessRow] = await tx
        .update(payments)
        .set({
          excessRefundedAt: new Date(),
          excessRefundReference: normalizedReference,
          excessRefundedByUserId: auth.user.id,
        })
        .where(
          and(
            eq(payments.id, paymentId),
            eq(payments.status, 'confirmed'),
            isNotNull(payments.excessAmount),
            isNull(payments.excessRefundedAt),
            collectedBy(collector),
          ),
        )
        .returning({ id: payments.id, bookingId: payments.bookingId });
      if (excessRow) return { kind: 'excess' as const, row: excessRow };

      const [row] = await tx
        .update(payments)
        .set({
          status: 'refunded',
          refundedAt: new Date(),
          refundReference: normalizedReference,
          refundedByUserId: auth.user.id,
        })
        .where(
          and(
            eq(payments.id, paymentId),
            eq(payments.status, 'refund_due'),
            collectedBy(collector),
          ),
        )
        .returning({
          id: payments.id,
          bookingId: payments.bookingId,
          tripPackId: payments.tripPackId,
          tourismBookingId: payments.tourismBookingId,
        });
      if (!row) {
        const [existing] = await tx
          .select({ id: payments.id })
          .from(payments)
          .where(and(eq(payments.id, paymentId), collectedBy(collector)));
        if (!existing) throw notFound('Payment not found');
        throw ApiException.conflict(
          'This payment is not awaiting a refund',
          'PAYMENT_NOT_REFUND_DUE',
        );
      }
      return { kind: 'refund' as const, row };
    });

    if (result.kind === 'excess') {
      await this.audit.record({
        action: 'payment.excess_refunded',
        actorUserId: auth.user.id,
        targetType: 'payment',
        targetId: result.row.id,
        ip: meta.ip,
        metadata: { bookingId: result.row.bookingId, reference: normalizedReference },
      });
      return;
    }

    const row = result.row;
    await this.audit.record({
      action: 'payment.refunded',
      actorUserId: auth.user.id,
      targetType: 'payment',
      targetId: row.id,
      ip: meta.ip,
      metadata: {
        bookingId: row.bookingId,
        tripPackId: row.tripPackId,
        reference: normalizedReference,
      },
    });
    this.notifications.later(async () => {
      const [payment] = await this.database.db
        .select()
        .from(payments)
        .where(eq(payments.id, row.id));
      const code = row.bookingId
        ? (await this.notifications.booking(row.bookingId)).code
        : row.tourismBookingId
          ? ((
              await this.database.db
                .select({ code: tourismBookings.code })
                .from(tourismBookings)
                .where(eq(tourismBookings.id, row.tourismBookingId))
            )[0]?.code ?? '')
          : ((
              await this.database.db
                .select({ code: tripPacks.code })
                .from(tripPacks)
                .where(eq(tripPacks.id, row.tripPackId!))
            )[0]?.code ?? '');
      return {
        kind: 'refund_sent',
        userIds: [payment!.userId],
        app: 'passenger',
        email: true,
        reference: row.bookingId
          ? { key: 'bookingId', id: row.bookingId }
          : row.tourismBookingId
            ? { key: 'tourismBookingId', id: row.tourismBookingId }
            : { key: 'tripPackId', id: row.tripPackId! },
        text: (m, locale) =>
          m.refundSent(
            code,
            formatPaymentAmount(
              payment!.refundAmount ?? payment!.receivedAmount ?? payment!.amount,
              payment!.currency,
              locale,
            ),
            normalizedReference,
          ),
      };
    });
  }

  // --- Helpers --------------------------------------------------------------------------------

  private async requireOrganization(organizationId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (!row) throw notFound('Organization not found');
  }

  /** Commission and balances per currency, one per organization id, in the same order. */
  private async summaries(organizationIds: string[]): Promise<OrganizationSettlement[]> {
    if (!organizationIds.length) return [];
    const earned = await this.database.db
      .select({
        organizationId: settlementEntries.organizationId,
        currency: settlementEntries.currency,
        gross: total(settlementEntries.gross),
        commission: total(settlementEntries.commission),
        earned: earnedTotal,
        forDrivers: forDriversTotal,
        collected: collectedTotal,
      })
      .from(settlementEntries)
      .where(inArray(settlementEntries.organizationId, organizationIds))
      .groupBy(settlementEntries.organizationId, settlementEntries.currency);
    const paid = await this.database.db
      .select({
        organizationId: payouts.organizationId,
        currency: payouts.currency,
        paidOut: paidOutTotal,
        received: receivedTotal,
      })
      .from(payouts)
      .where(and(inArray(payouts.organizationId, organizationIds), isNull(payouts.voidedAt)))
      .groupBy(payouts.organizationId, payouts.currency);
    const platform = await this.platformPolicy();
    const overrides = await this.database.db
      .select()
      .from(organizationPolicies)
      .where(inArray(organizationPolicies.organizationId, organizationIds));

    const drivers = await this.driverBalances(organizationIds);
    const totals = new Map<string, Totals>();
    for (const row of [...earned, ...paid] as Totals[]) {
      const key = `${row.organizationId}:${row.currency}`;
      totals.set(key, { ...totals.get(key), ...row });
    }
    return organizationIds.map((organizationId) => {
      const own = overrides.find((o) => o.organizationId === organizationId);
      return {
        organizationId,
        commissionRate: own?.commissionRate ?? platform.commissionRate,
        commissionOverride: own?.commissionRate ?? null,
        refundTiers: own?.refundTiers ?? platform.refundTiers,
        refundTiersOverride: own?.refundTiers ?? null,
        suburbanRefundTiers: platform.suburbanRefundTiers,
        rideCancellation: platform.rideCancellation,
        acceptsTripPacks: own?.acceptsTripPacks ?? false,
        paymentCollection: own?.paymentCollection ?? 'platform',
        balances: CURRENCIES.flatMap((currency) => {
          const t = totals.get(`${organizationId}:${currency}`);
          return t ? [balanceOf(t, currency)] : [];
        }),
        drivers: drivers.get(organizationId) ?? [],
      };
    });
  }
}

/** Validated tiers, or a 400 explaining what is wrong. */
export function checkTiers(tiers: RefundTier[]): RefundTier[] {
  const problem = refundTiersProblem(tiers);
  if (problem) throw invalid(problem);
  return tiers.map(({ hoursBefore, percent }) => ({ hoursBefore, percent }));
}

function balanceOf(t: Totals, currency: Currency): SettlementBalance {
  const earned = t.earned ?? '0.00';
  const collected = t.collected ?? '0.00';
  const paidOut = t.paidOut ?? '0.00';
  const received = t.received ?? '0.00';
  const s = (amount: string) => toScaled(amount, 2);
  return {
    currency,
    gross: t.gross ?? '0.00',
    commission: t.commission ?? '0.00',
    earned,
    collected,
    paidOut,
    received,
    forDrivers: t.forDrivers ?? '0.00',
    balance: fromScaled(s(earned) - s(collected) - s(paidOut) + s(received), 2),
  };
}

function toPayoutAccount(row: typeof driverPayoutAccounts.$inferSelect): DriverPayoutAccount {
  return {
    method: row.method,
    bank: row.bank,
    account: row.account,
    holderId: row.holderId,
    holderName: row.holderName,
  };
}

/**
 * A bank reference that already backs another payout (not voided). The same transfer cannot be
 * recorded twice, so one payout cannot hide inside another (ADR-207).
 */
export async function payoutReferenceUsed(
  db: Pick<DatabaseService['db'], 'select'>,
  reference: string,
  method: string,
  exceptPayoutId?: string,
): Promise<boolean> {
  const [used] = await db
    .select({ id: payouts.id })
    .from(payouts)
    .where(
      and(
        sql`lower(${payouts.reference}) = lower(${reference.trim()})`,
        sql`${payouts.method}::text = ${method}`,
        sql`${payouts.voidedAt} is null`,
        exceptPayoutId ? sql`${payouts.id} <> ${exceptPayoutId}` : undefined,
      ),
    )
    .limit(1);
  return Boolean(used);
}

export function toPayout(row: PayoutRow, driverName?: string | null): Payout {
  return {
    id: row.id,
    organizationId: row.organizationId,
    driver: row.driverUserId ? { id: row.driverUserId, name: driverName || '—' } : null,
    direction: row.direction,
    currency: row.currency,
    amount: row.amount,
    method: row.method,
    reference: row.reference,
    note: row.note,
    status: row.status,
    automatic: row.runWeek !== null,
    advanceDeduction: row.advanceDeduction,
    createdAt: row.createdAt.toISOString(),
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    approval: { needed: row.approvalsNeeded, approvedBy: row.approvedBy.length },
    voidRequest:
      row.voidRequestedAt && !row.voidedAt
        ? {
            requestedAt: row.voidRequestedAt.toISOString(),
            reason: row.voidRequestReason ?? '',
            needed: row.voidApprovalsNeeded,
            approvedBy: row.voidApprovedBy.length,
          }
        : null,
  };
}

/** `2026-10` → [Oct 1 00:00, Nov 1 00:00) in Venezuelan time. */
export function monthRange(month: string): [Date, Date] {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw invalid('month must look like 2026-10');
  const year = Number(match[1]);
  const index = Number(match[2]);
  const next = index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, '0')}`;
  return [
    new Date(`${month}-01T00:00:00${NETWORK_UTC_OFFSET}`),
    new Date(`${next}-01T00:00:00${NETWORK_UTC_OFFSET}`),
  ];
}
