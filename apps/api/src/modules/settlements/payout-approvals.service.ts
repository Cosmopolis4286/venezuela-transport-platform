import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PAYOUT_APPROVAL_MAX_APPROVERS,
  type Payout,
  type PayoutApprovalSettings,
} from '@vtp/shared-types';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { fromScaled, toScaled } from '../payments/money.js';
import {
  effectiveApprovals,
  financePeople,
  payoutApprovalSettings,
} from './payout-approval-rules.js';
import { payouts, platformSettings } from './settlements.schema.js';
import { toPayout } from './settlements.service.js';

type PayoutRow = typeof payouts.$inferSelect;

const notFound = () => new ApiException('NOT_FOUND', 'Payout not found', HttpStatus.NOT_FOUND);
const conflict = ApiException.conflict;
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

/**
 * Second approval of big payouts and of every void (ADR-209). The payout always counts against
 * the balance; the approvals decide whether it is confirmed, or whether a void takes effect.
 * With fewer than two finance people the same person may approve their own request.
 */
@Injectable()
export class PayoutApprovalsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async settings(): Promise<PayoutApprovalSettings> {
    const row = await payoutApprovalSettings(this.database.db);
    return {
      thresholdUsd: row.usd,
      thresholdVes: row.ves,
      approvalsRequired: row.required,
      financePeople: await financePeople(this.database.db),
    };
  }

  async setSettings(
    input: { thresholdUsd: string; thresholdVes: string; approvalsRequired: number },
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<PayoutApprovalSettings> {
    const usd = toScaled(input.thresholdUsd, 2);
    const ves = toScaled(input.thresholdVes, 2);
    if (usd <= 0n || ves <= 0n) throw invalid('The thresholds must be greater than zero');
    if (
      !Number.isInteger(input.approvalsRequired) ||
      input.approvalsRequired < 1 ||
      input.approvalsRequired > PAYOUT_APPROVAL_MAX_APPROVERS
    ) {
      throw invalid(`Approvers must be from 1 to ${PAYOUT_APPROVAL_MAX_APPROVERS}`);
    }
    const before = await this.settings();
    await this.database.db
      .update(platformSettings)
      .set({
        payoutApprovalUsd: fromScaled(usd, 2),
        payoutApprovalVes: fromScaled(ves, 2),
        payoutApprovalsRequired: input.approvalsRequired,
        updatedByUserId: auth.user.id,
      })
      .where(eq(platformSettings.id, 1));
    await this.audit.record({
      action: 'settlement.payout_approval_settings',
      actorUserId: auth.user.id,
      targetType: 'platform_settings',
      ip: meta.ip,
      metadata: {
        before: {
          usd: before.thresholdUsd,
          ves: before.thresholdVes,
          approvers: before.approvalsRequired,
        },
        after: {
          usd: fromScaled(usd, 2),
          ves: fromScaled(ves, 2),
          approvers: input.approvalsRequired,
        },
      },
    });
    return this.settings();
  }

  /** Payouts waiting for approval, and void requests waiting for approval, oldest first. */
  async awaiting(): Promise<Payout[]> {
    const rows = await this.database.db
      .select({
        payout: payouts,
        driverName: sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`,
      })
      .from(payouts)
      .leftJoin(users, eq(users.id, payouts.driverUserId))
      .where(
        and(
          sql`${payouts.voidedAt} is null`,
          or(
            sql`${payouts.approvalsNeeded} > 0 and cardinality(${payouts.approvedBy}) < ${payouts.approvalsNeeded}`,
            sql`${payouts.voidRequestedAt} is not null`,
          ),
        ),
      )
      .orderBy(desc(payouts.createdAt))
      .limit(100);
    return rows.map(({ payout, driverName }) => toPayout(payout, driverName));
  }

  /** Another finance person (or the only one) approves a big payout. */
  async approve(payoutId: string, auth: Authenticated, meta: RequestMeta): Promise<Payout> {
    const { row, selfApproved } = await this.database.db.transaction(async (tx) => {
      const row = await this.lock(tx, payoutId);
      if (row.voidedAt) throw conflict('This payout was voided', 'PAYOUT_ALREADY_VOIDED');
      if (row.approvalsNeeded === 0) {
        throw conflict('This payout does not need approval', 'PAYOUT_APPROVAL_NOT_NEEDED');
      }
      const people = await financePeople(tx);
      const needed = effectiveApprovals(row.approvalsNeeded, people);
      if (row.approvedBy.length >= needed || row.approvedBy.includes(auth.user.id)) {
        throw conflict('Already approved', 'PAYOUT_ALREADY_APPROVED');
      }
      const own = row.createdByUserId === auth.user.id;
      if (own && people >= 2) {
        throw conflict('Another person must approve it', 'PAYOUT_CANNOT_APPROVE_OWN');
      }
      const [updated] = await tx
        .update(payouts)
        .set({ approvedBy: [...row.approvedBy, auth.user.id] })
        .where(eq(payouts.id, payoutId))
        .returning();
      return { row: updated!, selfApproved: own };
    });
    await this.audit.record({
      action: 'settlement.payout_approved',
      actorUserId: auth.user.id,
      targetType: 'payout',
      targetId: payoutId,
      ip: meta.ip,
      metadata: { organizationId: row.organizationId, selfApproved },
    });
    return this.one(payoutId);
  }

  /** Asks to void a payout; it keeps counting until enough other people approve. */
  async requestVoid(
    payoutId: string,
    reason: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<Payout> {
    const row = await this.database.db.transaction(async (tx) => {
      const row = await this.lock(tx, payoutId);
      if (row.voidedAt) throw conflict('This payout was already voided', 'PAYOUT_ALREADY_VOIDED');
      if (row.voidRequestedAt) {
        throw conflict('A void request is already waiting', 'PAYOUT_VOID_PENDING');
      }
      const settings = await payoutApprovalSettings(tx);
      const [updated] = await tx
        .update(payouts)
        .set({
          voidRequestedAt: new Date(),
          voidRequestedByUserId: auth.user.id,
          voidRequestReason: reason.trim(),
          voidApprovalsNeeded: settings.required,
          voidApprovedBy: [],
        })
        .where(eq(payouts.id, payoutId))
        .returning();
      return updated!;
    });
    await this.audit.record({
      action: 'settlement.payout_void_requested',
      actorUserId: auth.user.id,
      targetType: 'payout',
      targetId: payoutId,
      ip: meta.ip,
      metadata: { organizationId: row.organizationId, reason: row.voidRequestReason },
    });
    return this.one(payoutId);
  }

  /** Approves the void; with enough approvals the payout is voided and its amount comes back. */
  async approveVoid(payoutId: string, auth: Authenticated, meta: RequestMeta): Promise<Payout> {
    const { row, selfApproved } = await this.database.db.transaction(async (tx) => {
      const row = await this.lock(tx, payoutId);
      if (row.voidedAt) throw conflict('This payout was already voided', 'PAYOUT_ALREADY_VOIDED');
      if (!row.voidRequestedAt) {
        throw conflict('There is no void request', 'PAYOUT_NO_VOID_REQUEST');
      }
      const people = await financePeople(tx);
      const needed = effectiveApprovals(row.voidApprovalsNeeded, people);
      if (row.voidApprovedBy.includes(auth.user.id)) {
        throw conflict('Already approved', 'PAYOUT_ALREADY_APPROVED');
      }
      const own = row.voidRequestedByUserId === auth.user.id;
      if (own && people >= 2) {
        throw conflict('Another person must approve it', 'PAYOUT_CANNOT_APPROVE_OWN');
      }
      const approvedBy = [...row.voidApprovedBy, auth.user.id];
      const [updated] = await tx
        .update(payouts)
        .set({
          voidApprovedBy: approvedBy,
          ...(approvedBy.length >= needed
            ? {
                voidedAt: new Date(),
                voidReason: row.voidRequestReason,
                voidedByUserId: auth.user.id,
              }
            : {}),
        })
        .where(eq(payouts.id, payoutId))
        .returning();
      return { row: updated!, selfApproved: own };
    });
    await this.audit.record({
      action: row.voidedAt ? 'settlement.payout_voided' : 'settlement.payout_void_approved',
      actorUserId: auth.user.id,
      targetType: 'payout',
      targetId: payoutId,
      ip: meta.ip,
      metadata: {
        organizationId: row.organizationId,
        reason: row.voidRequestReason,
        selfApproved,
      },
    });
    return this.one(payoutId);
  }

  /** Withdraws a void request (a mistaken click); the payout stays as it was. */
  async cancelVoid(payoutId: string, auth: Authenticated, meta: RequestMeta): Promise<Payout> {
    const row = await this.database.db.transaction(async (tx) => {
      const row = await this.lock(tx, payoutId);
      if (row.voidedAt || !row.voidRequestedAt) {
        throw conflict('There is no void request', 'PAYOUT_NO_VOID_REQUEST');
      }
      await tx
        .update(payouts)
        .set({
          voidRequestedAt: null,
          voidRequestedByUserId: null,
          voidRequestReason: null,
          voidApprovalsNeeded: 0,
          voidApprovedBy: [],
        })
        .where(eq(payouts.id, payoutId));
      return row;
    });
    await this.audit.record({
      action: 'settlement.payout_void_cancelled',
      actorUserId: auth.user.id,
      targetType: 'payout',
      targetId: payoutId,
      ip: meta.ip,
      metadata: { organizationId: row.organizationId },
    });
    return this.one(payoutId);
  }

  private async lock(
    tx: Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0],
    payoutId: string,
  ): Promise<PayoutRow> {
    const [row] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).for('update');
    if (!row) throw notFound();
    return row;
  }

  private async one(payoutId: string): Promise<Payout> {
    const [row] = await this.database.db
      .select({
        payout: payouts,
        driverName: sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`,
      })
      .from(payouts)
      .leftJoin(users, eq(users.id, payouts.driverUserId))
      .where(eq(payouts.id, payoutId));
    return toPayout(row!.payout, row!.driverName);
  }
}
