import { HttpStatus, Injectable } from '@nestjs/common';
import {
  COLLECTION_REQUEST_NOTE_MAX,
  COLLECTION_REQUEST_NOTE_MIN,
  type AdminCollectionRequest,
  type CollectionRequest,
  type OrganizationCollectionRequests,
} from '@vtp/shared-types';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { paymentAccounts } from '../payments/payments.schema.js';
import { recordSettingChanges } from './settings-history.js';
import { organizationPolicies, paymentCollectionRequests } from './settlements.schema.js';

type Row = typeof paymentCollectionRequests.$inferSelect;

const HISTORY = 10;
const PG_UNIQUE_VIOLATION = '23505';

const notFound = () => new ApiException('NOT_FOUND', 'Request not found', HttpStatus.NOT_FOUND);

const fullName = sql<string>`coalesce(nullif(trim(${users.firstName} || ' ' || ${users.lastName}), ''), '—')`;

/**
 * An organization asks to collect passengers' payments in its own accounts, and an administrator
 * answers (ADR-191). Approving is what flips `organization_policies.payment_collection`; the
 * ledger and the payment flows already follow that switch (ADR-027).
 */
@Injectable()
export class CollectionRequestsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private view(row: Row, requestedBy: string): CollectionRequest {
    return {
      id: row.id,
      status: row.status,
      note: row.note,
      decisionNote: row.decisionNote,
      requestedBy,
      createdAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
    };
  }

  private async activeAccounts(organizationId: string): Promise<number> {
    const [row] = await this.database.db
      .select({ count: sql<number>`count(*)::int` })
      .from(paymentAccounts)
      .where(
        and(eq(paymentAccounts.organizationId, organizationId), eq(paymentAccounts.active, true)),
      );
    return row?.count ?? 0;
  }

  private async collection(organizationId: string): Promise<'platform' | 'operator'> {
    const [policy] = await this.database.db
      .select({ paymentCollection: organizationPolicies.paymentCollection })
      .from(organizationPolicies)
      .where(eq(organizationPolicies.organizationId, organizationId));
    return policy?.paymentCollection ?? 'platform';
  }

  // --- The organization -----------------------------------------------------------------------

  async forOrganization(organizationId: string): Promise<OrganizationCollectionRequests> {
    const rows = await this.database.db
      .select({ row: paymentCollectionRequests, by: fullName })
      .from(paymentCollectionRequests)
      .leftJoin(users, eq(users.id, paymentCollectionRequests.requestedByUserId))
      .where(eq(paymentCollectionRequests.organizationId, organizationId))
      .orderBy(desc(paymentCollectionRequests.createdAt))
      .limit(HISTORY);
    return {
      paymentCollection: await this.collection(organizationId),
      activeAccounts: await this.activeAccounts(organizationId),
      requests: rows.map((r) => this.view(r.row, r.by ?? '—')),
    };
  }

  async create(
    organizationId: string,
    note: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<OrganizationCollectionRequests> {
    const text = note.trim();
    if (text.length < COLLECTION_REQUEST_NOTE_MIN || text.length > COLLECTION_REQUEST_NOTE_MAX) {
      throw new ApiException(
        'VALIDATION_FAILED',
        `The note must have ${COLLECTION_REQUEST_NOTE_MIN}–${COLLECTION_REQUEST_NOTE_MAX} characters`,
        HttpStatus.BAD_REQUEST,
      );
    }
    if ((await this.collection(organizationId)) === 'operator') {
      throw ApiException.conflict('The organization already collects', 'COLLECTION_ALREADY_OWN');
    }
    if ((await this.activeAccounts(organizationId)) === 0) {
      throw ApiException.conflict(
        'Add an active collection account first',
        'COLLECTION_REQUEST_NEEDS_ACCOUNT',
      );
    }
    try {
      const [row] = await this.database.db
        .insert(paymentCollectionRequests)
        .values({ organizationId, requestedByUserId: auth.user.id, note: text })
        .returning();
      await this.audit.record({
        action: 'payment_collection.requested',
        actorUserId: auth.user.id,
        targetType: 'organization',
        targetId: organizationId,
        ip: meta.ip,
        metadata: { requestId: row!.id },
      });
    } catch (error) {
      // The partial unique index: one pending request per organization, even with two clicks.
      if (
        (error as { code?: string; cause?: { code?: string } }).cause?.code === PG_UNIQUE_VIOLATION
      ) {
        throw ApiException.conflict('A request is already pending', 'COLLECTION_REQUEST_PENDING');
      }
      throw error;
    }
    return this.forOrganization(organizationId);
  }

  /** The organization withdraws a request nobody answered yet. */
  async cancel(
    organizationId: string,
    requestId: string,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<OrganizationCollectionRequests> {
    const [row] = await this.database.db
      .update(paymentCollectionRequests)
      .set({ status: 'cancelled', decidedAt: new Date(), decidedByUserId: auth.user.id })
      .where(
        and(
          eq(paymentCollectionRequests.id, requestId),
          eq(paymentCollectionRequests.organizationId, organizationId),
          eq(paymentCollectionRequests.status, 'pending'),
        ),
      )
      .returning({ id: paymentCollectionRequests.id });
    if (!row) {
      const [exists] = await this.database.db
        .select({ id: paymentCollectionRequests.id })
        .from(paymentCollectionRequests)
        .where(
          and(
            eq(paymentCollectionRequests.id, requestId),
            eq(paymentCollectionRequests.organizationId, organizationId),
          ),
        );
      if (!exists) throw notFound();
      throw ApiException.conflict('The request was already answered', 'COLLECTION_REQUEST_DECIDED');
    }
    await this.audit.record({
      action: 'payment_collection.request_cancelled',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: { requestId },
    });
    return this.forOrganization(organizationId);
  }

  // --- Platform administrators ----------------------------------------------------------------

  async pending(): Promise<AdminCollectionRequest[]> {
    const rows = await this.database.db
      .select({
        row: paymentCollectionRequests,
        by: fullName,
        orgName: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        accounts: sql<number>`(select count(*)::int from ${paymentAccounts} where ${paymentAccounts.organizationId} = ${paymentCollectionRequests.organizationId} and ${paymentAccounts.active})`,
      })
      .from(paymentCollectionRequests)
      .innerJoin(organizations, eq(organizations.id, paymentCollectionRequests.organizationId))
      .leftJoin(users, eq(users.id, paymentCollectionRequests.requestedByUserId))
      .where(eq(paymentCollectionRequests.status, 'pending'))
      .orderBy(asc(paymentCollectionRequests.createdAt));
    return rows.map((r) => ({
      ...this.view(r.row, r.by ?? '—'),
      organization: { id: r.row.organizationId, name: r.orgName },
      activeAccounts: r.accounts,
    }));
  }

  async approve(
    requestId: string,
    note: string | undefined,
    auth: Authenticated,
    meta: RequestMeta,
  ) {
    const organizationId = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(paymentCollectionRequests)
        .where(eq(paymentCollectionRequests.id, requestId))
        .for('update');
      if (!row) throw notFound();
      if (row.status !== 'pending') {
        throw ApiException.conflict(
          'The request was already answered',
          'COLLECTION_REQUEST_DECIDED',
        );
      }
      const [accounts] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(paymentAccounts)
        .where(
          and(
            eq(paymentAccounts.organizationId, row.organizationId),
            eq(paymentAccounts.active, true),
          ),
        );
      // Without an active account no method could be offered, and nobody could pay.
      if (!accounts?.count) {
        throw ApiException.conflict(
          'The organization has no active collection account',
          'COLLECTION_REQUEST_NEEDS_ACCOUNT',
        );
      }
      const [current] = await tx
        .select()
        .from(organizationPolicies)
        .where(eq(organizationPolicies.organizationId, row.organizationId));
      await tx
        .insert(organizationPolicies)
        .values({
          organizationId: row.organizationId,
          paymentCollection: 'operator',
          updatedByUserId: auth.user.id,
        })
        .onConflictDoUpdate({
          target: organizationPolicies.organizationId,
          set: {
            paymentCollection: 'operator',
            updatedByUserId: auth.user.id,
            updatedAt: new Date(),
          },
        });
      await recordSettingChanges(tx, {
        organizationId: row.organizationId,
        userId: auth.user.id,
        reason: 'Solicitud de cobro con cuentas propias aprobada',
        changes: [{ key: 'payment_collection', from: current?.paymentCollection, to: 'operator' }],
      });
      await tx
        .update(paymentCollectionRequests)
        .set({
          status: 'approved',
          decisionNote: note?.trim() || null,
          decidedByUserId: auth.user.id,
          decidedAt: new Date(),
        })
        .where(eq(paymentCollectionRequests.id, requestId));
      return row.organizationId;
    });
    await this.audit.record({
      action: 'payment_collection.approved',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: { requestId },
    });
  }

  async reject(requestId: string, note: string, auth: Authenticated, meta: RequestMeta) {
    const reason = note.trim();
    if (reason.length < 3 || reason.length > 300) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Explain why (3–300 characters)',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [row] = await this.database.db
      .update(paymentCollectionRequests)
      .set({
        status: 'rejected',
        decisionNote: reason,
        decidedByUserId: auth.user.id,
        decidedAt: new Date(),
      })
      .where(
        and(
          eq(paymentCollectionRequests.id, requestId),
          eq(paymentCollectionRequests.status, 'pending'),
        ),
      )
      .returning({ organizationId: paymentCollectionRequests.organizationId });
    if (!row) {
      const [exists] = await this.database.db
        .select({ id: paymentCollectionRequests.id })
        .from(paymentCollectionRequests)
        .where(eq(paymentCollectionRequests.id, requestId));
      if (!exists) throw notFound();
      throw ApiException.conflict('The request was already answered', 'COLLECTION_REQUEST_DECIDED');
    }
    await this.audit.record({
      action: 'payment_collection.rejected',
      actorUserId: auth.user.id,
      targetType: 'organization',
      targetId: row.organizationId,
      ip: meta.ip,
      metadata: { requestId },
    });
  }
}
