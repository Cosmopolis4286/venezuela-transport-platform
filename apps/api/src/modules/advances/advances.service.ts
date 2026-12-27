import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DEBT_PAYMENT_METHODS,
  OPEN_ADVANCE_STATUSES,
  PLATFORM_ROLES,
  formatMoney,
  platformRoleHasPermission,
  type AdminAdvance,
  type AdminAdvances,
  type AdvanceBlock,
  type AdvancePaymentReport,
  type DriverAdvance,
  type MarkAdvanceSentRequest,
  type MyAdvances,
  type ReportAdvancePaymentRequest,
  type RequestAdvanceRequest,
} from '@vtp/shared-types';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { DriverLevelsService } from '../driver-levels/driver-levels.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { fromScaled, toScaled } from '../payments/money.js';
import { paymentAccounts } from '../payments/payments.schema.js';
import { driverPayoutAccounts } from '../settlements/settlements.schema.js';
import { outstandingOf } from './advance-math.js';
import { recordRepayment } from './advance-repayment.js';
import {
  driverAdvanceReports,
  driverAdvances,
  type DriverAdvanceReportRow,
  type DriverAdvanceRow,
} from './advances.schema.js';
import { MAX_ADVANCE_LIMIT } from '@vtp/shared-types';

const conflict = ApiException.conflict;
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Advance not found', HttpStatus.NOT_FOUND);
const financeRoles = () =>
  PLATFORM_ROLES.filter((r) => platformRoleHasPermission(r, 'finance.manage'));

/**
 * Advances with a discount for independent drivers (ADR-310). The driver asks within the limit of
 * their level; finance approves and transfers by hand; a share of each weekly payout repays it
 * (see `advanceDeductionFor`), and the driver can also report a payment that finance confirms.
 * Nothing is reachable while the levels' financing switch is off.
 */
@Injectable()
export class AdvancesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly levels: DriverLevelsService,
  ) {}

  // --- The driver -----------------------------------------------------------------------------

  /** The driver's offer, open advance and history; 404 unless financing is on for an independent. */
  async mine(userId: string): Promise<MyAdvances> {
    const settings = await this.levels.settings();
    if (!settings.financingEnabled) throw notFound();
    const me = await this.levels.mine(userId);
    const limit = me.level?.advanceLimit ?? '0.00';
    const rows = await this.database.db
      .select()
      .from(driverAdvances)
      .where(eq(driverAdvances.userId, userId))
      .orderBy(desc(driverAdvances.createdAt))
      .limit(20);
    const reports = await this.latestReports(rows.map((r) => r.id));
    const advances = rows.map((r) => toAdvance(r, reports.get(r.id) ?? null));
    const open = advances.find((a) => OPEN_ADVANCE_STATUSES.includes(a.status)) ?? null;
    let blocked: AdvanceBlock | null = null;
    if (!me.level) blocked = 'no_level';
    else if (!me.level.financing || Number(limit) <= 0) blocked = 'level_without_advance';
    else if (me.held) blocked = 'held';
    else if (open) blocked = 'open_advance';
    else if (!(await this.hasPayoutAccount(userId))) blocked = 'no_payout_account';
    const accounts = await this.database.db
      .select({ method: paymentAccounts.method, fields: paymentAccounts.fields })
      .from(paymentAccounts)
      .where(and(sql`${paymentAccounts.organizationId} is null`, eq(paymentAccounts.active, true)));
    return {
      limit,
      blocked,
      weeklyPercent: settings.advanceWeeklyPercent,
      open,
      history: advances.filter((a) => a !== open),
      accounts: accounts
        .filter((a) => DEBT_PAYMENT_METHODS.USD.includes(a.method))
        .map((a) => ({ method: 'usdt' as const, fields: a.fields as Record<string, string> })),
    };
  }

  async request(
    auth: Authenticated,
    input: RequestAdvanceRequest,
    meta: RequestMeta,
  ): Promise<MyAdvances> {
    const userId = auth.user.id;
    const offer = await this.mine(userId);
    if (offer.blocked === 'open_advance') {
      throw conflict('You already have an advance in progress', 'ADVANCE_ALREADY_OPEN');
    }
    if (offer.blocked) throw conflict('Advances are not available', 'ADVANCE_NOT_AVAILABLE');
    const amount = toScaled(input.amount, 2);
    if (amount <= 0n) throw invalid('The amount must be greater than zero');
    if (amount > toScaled(offer.limit, 2) || amount > toScaled(String(MAX_ADVANCE_LIMIT), 2)) {
      throw conflict('The amount is above the limit of your level', 'ADVANCE_OVER_LIMIT');
    }
    const me = await this.levels.mine(userId);
    const [line] = await this.database.db
      .select({ id: organizations.id })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.role, 'driver'),
          eq(organizations.operatedByPlatform, true),
        ),
      )
      .limit(1);
    if (!line) throw conflict('Advances are not available', 'ADVANCE_NOT_AVAILABLE');
    const [row] = await this.database.db
      .insert(driverAdvances)
      .values({
        userId,
        organizationId: line.id,
        amount: fromScaled(amount, 2),
        levelName: me.level!.name,
        note: input.note?.trim() || null,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw conflict('You already have an advance in progress', 'ADVANCE_ALREADY_OPEN');
    await this.audit.record({
      action: 'advance.requested',
      actorUserId: userId,
      targetType: 'driver_advance',
      targetId: row.id,
      ip: meta.ip,
      metadata: { amount: row.amount, level: row.levelName },
    });
    const name =
      [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ') || 'Un conductor';
    this.notifications.later(async () => ({
      kind: 'advance_requested',
      userIds: await this.financeUsers(),
      app: 'transport',
      text: (m, locale) => m.advanceRequested(name, formatMoney(row.amount, 'USD', locale)),
    }));
    return this.mine(userId);
  }

  /** The driver withdraws a request that nobody has transferred yet. */
  async cancel(auth: Authenticated, id: string, meta: RequestMeta): Promise<MyAdvances> {
    const [row] = await this.database.db
      .update(driverAdvances)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(
        and(
          eq(driverAdvances.id, id),
          eq(driverAdvances.userId, auth.user.id),
          inArray(driverAdvances.status, ['requested', 'approved']),
        ),
      )
      .returning();
    if (!row) throw await this.wrongState(id, auth.user.id);
    await this.audit.record({
      action: 'advance.cancelled',
      actorUserId: auth.user.id,
      targetType: 'driver_advance',
      targetId: id,
      ip: meta.ip,
    });
    return this.mine(auth.user.id);
  }

  /** The driver reports a payment of what they still owe; finance confirms or rejects it. */
  async reportPayment(
    auth: Authenticated,
    id: string,
    input: ReportAdvancePaymentRequest,
    meta: RequestMeta,
  ): Promise<MyAdvances> {
    const [advance] = await this.database.db
      .select()
      .from(driverAdvances)
      .where(and(eq(driverAdvances.id, id), eq(driverAdvances.userId, auth.user.id)));
    if (!advance) throw notFound();
    if (advance.status !== 'sent') {
      throw conflict('There is nothing to repay yet', 'ADVANCE_WRONG_STATE');
    }
    const amount = toScaled(input.amount, 2);
    if (amount <= 0n) throw invalid('The amount must be greater than zero');
    if (amount > toScaled(outstandingOf(advance.amount, advance.repaid), 2)) {
      throw conflict('The payment is larger than what is left', 'ADVANCE_PAYMENT_EXCEEDS');
    }
    const reference = input.reference.trim();
    if (!reference) throw invalid('Type the operation number');
    const [used] = await this.database.db
      .select({ id: driverAdvanceReports.id })
      .from(driverAdvanceReports)
      .where(
        and(
          eq(driverAdvanceReports.method, input.method),
          sql`lower(${driverAdvanceReports.reference}) = lower(${reference})`,
          inArray(driverAdvanceReports.status, ['reported', 'confirmed']),
        ),
      )
      .limit(1);
    if (used) {
      throw conflict('That operation number was already used', 'OPERATION_NUMBER_USED');
    }
    const [row] = await this.database.db
      .insert(driverAdvanceReports)
      .values({
        advanceId: id,
        userId: auth.user.id,
        amount: fromScaled(amount, 2),
        method: input.method,
        reference,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw conflict('A reported payment is being checked', 'DEBT_REPORT_PENDING');
    await this.audit.record({
      action: 'advance.payment_reported',
      actorUserId: auth.user.id,
      targetType: 'driver_advance',
      targetId: id,
      ip: meta.ip,
      metadata: { amount: row.amount, method: row.method },
    });
    const name =
      [auth.user.firstName, auth.user.lastName].filter(Boolean).join(' ') || 'Un conductor';
    this.notifications.later(async () => ({
      kind: 'advance_requested',
      userIds: await this.financeUsers(),
      app: 'transport',
      text: (m, locale) => m.advanceRequested(name, formatMoney(row.amount, 'USD', locale)),
    }));
    return this.mine(auth.user.id);
  }

  // --- Finance --------------------------------------------------------------------------------

  async list(): Promise<AdminAdvances> {
    const db = this.database.db;
    const rows = await db
      .select({
        advance: driverAdvances,
        name: sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`,
        phone: users.phone,
        line: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        account: driverPayoutAccounts,
      })
      .from(driverAdvances)
      .innerJoin(users, eq(users.id, driverAdvances.userId))
      .innerJoin(organizations, eq(organizations.id, driverAdvances.organizationId))
      .leftJoin(driverPayoutAccounts, eq(driverPayoutAccounts.userId, driverAdvances.userId))
      .orderBy(desc(driverAdvances.createdAt))
      .limit(300);
    const reports = await this.latestReports(rows.map((r) => r.advance.id));
    const all: AdminAdvance[] = rows.map(({ advance, name, phone, line, account }) => ({
      ...toAdvance(advance, reports.get(advance.id) ?? null),
      driver: { id: advance.userId, name: name || '—', phone },
      line,
      account: account
        ? {
            method: account.method,
            bank: account.bank,
            account: account.account,
            holderId: account.holderId,
            holderName: account.holderName,
          }
        : null,
    }));
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [sums] = await db
      .select({
        outstanding: sql<string>`coalesce(sum(${driverAdvances.amount} - ${driverAdvances.repaid}) filter (where ${driverAdvances.status} = 'sent'), 0)::numeric(14,2)::text`,
        sent: sql<string>`coalesce(sum(${driverAdvances.amount}) filter (where ${driverAdvances.sentAt} >= ${monthStart}), 0)::numeric(14,2)::text`,
      })
      .from(driverAdvances);
    const [repaid] = await db
      .select({
        total: sql<string>`coalesce(sum(r.amount), 0)::numeric(14,2)::text`,
      })
      .from(sql`driver_advance_repayments r`)
      .where(gte(sql`r.created_at`, monthStart));
    return {
      requested: all.filter((a) => a.status === 'requested').reverse(),
      approved: all.filter((a) => a.status === 'approved').reverse(),
      outstanding: all.filter((a) => a.status === 'sent'),
      recent: all
        .filter((a) => ['repaid', 'rejected', 'cancelled'].includes(a.status))
        .slice(0, 30),
      totals: {
        outstanding: sums?.outstanding ?? '0.00',
        sentThisMonth: sums?.sent ?? '0.00',
        repaidThisMonth: repaid?.total ?? '0.00',
      },
    };
  }

  async approve(auth: Authenticated, id: string, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db
      .update(driverAdvances)
      .set({
        status: 'approved',
        reviewedBy: auth.user.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(driverAdvances.id, id), eq(driverAdvances.status, 'requested')))
      .returning();
    if (!row) throw await this.wrongState(id);
    await this.record('advance.approved', auth, id, meta);
    this.tell(row, 'approved', null);
  }

  async reject(auth: Authenticated, id: string, reason: string, meta: RequestMeta): Promise<void> {
    const why = reason.trim();
    if (!why) throw invalid('Explain why in reason');
    const [row] = await this.database.db
      .update(driverAdvances)
      .set({
        status: 'rejected',
        rejectionReason: why,
        reviewedBy: auth.user.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(eq(driverAdvances.id, id), inArray(driverAdvances.status, ['requested', 'approved'])),
      )
      .returning();
    if (!row) throw await this.wrongState(id);
    await this.record('advance.rejected', auth, id, meta);
    this.tell(row, 'rejected', why);
  }

  /** Finance transferred the money: from now the driver owes it. */
  async markSent(
    auth: Authenticated,
    id: string,
    input: MarkAdvanceSentRequest,
    meta: RequestMeta,
  ): Promise<void> {
    const reference = input.reference.trim();
    if (!reference) throw invalid('Type the reference of the transfer');
    const [row] = await this.database.db
      .update(driverAdvances)
      .set({
        status: 'sent',
        method: input.method,
        reference,
        sentBy: auth.user.id,
        sentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(driverAdvances.id, id), eq(driverAdvances.status, 'approved')))
      .returning();
    if (!row) throw await this.wrongState(id);
    await this.record('advance.sent', auth, id, meta);
    this.tell(row, 'sent', reference);
  }

  /** The money arrived: recorded as a repayment, never above what is left. */
  async confirmPayment(
    auth: Authenticated,
    advanceId: string,
    reportId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const result = await this.database.db.transaction(async (tx) => {
      const [advance] = await tx
        .select()
        .from(driverAdvances)
        .where(eq(driverAdvances.id, advanceId))
        .for('update');
      if (!advance) throw notFound();
      const [report] = await tx
        .update(driverAdvanceReports)
        .set({ status: 'confirmed', reviewedBy: auth.user.id, reviewedAt: new Date() })
        .where(
          and(
            eq(driverAdvanceReports.id, reportId),
            eq(driverAdvanceReports.advanceId, advanceId),
            eq(driverAdvanceReports.status, 'reported'),
          ),
        )
        .returning();
      if (!report || advance.status !== 'sent') {
        throw conflict('This payment was already reviewed', 'ADVANCE_WRONG_STATE');
      }
      if (toScaled(report.amount, 2) > toScaled(outstandingOf(advance.amount, advance.repaid), 2)) {
        throw conflict('The payment is larger than what is left', 'ADVANCE_PAYMENT_EXCEEDS');
      }
      await recordRepayment(tx, advanceId, report.amount, { kind: 'report', reportId });
      const [after] = await tx
        .select()
        .from(driverAdvances)
        .where(eq(driverAdvances.id, advanceId));
      return { advance: after!, report };
    });
    await this.record('advance.payment_confirmed', auth, advanceId, meta);
    this.tell(result.advance, 'payment_confirmed', null, result.report.amount);
    if (result.advance.status === 'repaid') this.tell(result.advance, 'repaid', null);
  }

  async rejectPayment(
    auth: Authenticated,
    advanceId: string,
    reportId: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<void> {
    const why = reason.trim();
    if (!why) throw invalid('Explain why in reason');
    const [report] = await this.database.db
      .update(driverAdvanceReports)
      .set({
        status: 'rejected',
        rejectionReason: why,
        reviewedBy: auth.user.id,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(driverAdvanceReports.id, reportId),
          eq(driverAdvanceReports.advanceId, advanceId),
          eq(driverAdvanceReports.status, 'reported'),
        ),
      )
      .returning();
    if (!report) throw await this.wrongState(advanceId);
    await this.record('advance.payment_rejected', auth, advanceId, meta);
    const [advance] = await this.database.db
      .select()
      .from(driverAdvances)
      .where(eq(driverAdvances.id, advanceId));
    if (advance) this.tell(advance, 'payment_rejected', why, report.amount);
  }

  // --- Helpers --------------------------------------------------------------------------------

  private async latestReports(ids: string[]): Promise<Map<string, AdvancePaymentReport>> {
    if (!ids.length) return new Map();
    const rows = await this.database.db
      .select()
      .from(driverAdvanceReports)
      .where(inArray(driverAdvanceReports.advanceId, ids))
      .orderBy(desc(driverAdvanceReports.createdAt));
    const result = new Map<string, AdvancePaymentReport>();
    for (const row of rows) {
      // Waiting or rejected: a confirmed one is already in `repaid`.
      if (row.status !== 'confirmed' && !result.has(row.advanceId)) {
        result.set(row.advanceId, toReport(row));
      }
    }
    return result;
  }

  private async hasPayoutAccount(userId: string): Promise<boolean> {
    const [row] = await this.database.db
      .select({ userId: driverPayoutAccounts.userId })
      .from(driverPayoutAccounts)
      .where(eq(driverPayoutAccounts.userId, userId));
    return Boolean(row);
  }

  private async financeUsers(): Promise<string[]> {
    return (
      await this.database.db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.platformRole, financeRoles()))
    ).map((u) => u.id);
  }

  private async wrongState(id: string, userId?: string): Promise<ApiException> {
    const [exists] = await this.database.db
      .select({ id: driverAdvances.id })
      .from(driverAdvances)
      .where(
        and(eq(driverAdvances.id, id), userId ? eq(driverAdvances.userId, userId) : undefined),
      );
    return exists ? conflict('This advance changed state', 'ADVANCE_WRONG_STATE') : notFound();
  }

  private async record(action: string, auth: Authenticated, id: string, meta: RequestMeta) {
    await this.audit.record({
      action,
      actorUserId: auth.user.id,
      targetType: 'driver_advance',
      targetId: id,
      ip: meta.ip,
    });
  }

  private tell(
    row: DriverAdvanceRow,
    step: 'approved' | 'rejected' | 'sent' | 'repaid' | 'payment_confirmed' | 'payment_rejected',
    detail: string | null,
    amount = row.amount,
  ) {
    this.notifications.send({
      kind: 'advance_update',
      userIds: [row.userId],
      app: 'transport',
      email: step === 'sent' || step === 'rejected',
      text: (m, locale) => m.advanceUpdated(step, formatMoney(amount, 'USD', locale), detail),
    });
  }
}

function toReport(row: DriverAdvanceReportRow): AdvancePaymentReport {
  return {
    id: row.id,
    amount: row.amount,
    method: row.method as AdvancePaymentReport['method'],
    reference: row.reference,
    status: row.status,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAdvance(row: DriverAdvanceRow, report: AdvancePaymentReport | null): DriverAdvance {
  return {
    id: row.id,
    amount: row.amount,
    repaid: row.repaid,
    outstanding: outstandingOf(row.amount, row.repaid),
    status: row.status,
    note: row.note,
    rejectionReason: row.rejectionReason,
    levelName: row.levelName,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    repaidAt: row.repaidAt?.toISOString() ?? null,
    report,
  };
}
