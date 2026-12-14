import { HttpStatus, Injectable } from '@nestjs/common';
import type { PaymentMethod, PaymentMethodRule } from '@vtp/shared-types';
import { and, eq, isNull, or } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { blockedMethods, methodRules } from './method-rules.js';
import { paymentMethodRules } from './payments.schema.js';

const notFound = (message: string) => new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);

/**
 * Which payment methods the platform and each organization allow (ADR-103). Cash on boarding is not
 * one of them: it has no switch at any level.
 */
@Injectable()
export class PaymentMethodRulesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private rowsFor(organizationId: string | null) {
    return this.database.db
      .select({
        organizationId: paymentMethodRules.organizationId,
        method: paymentMethodRules.method,
        enabled: paymentMethodRules.enabled,
      })
      .from(paymentMethodRules)
      .where(
        organizationId
          ? or(
              isNull(paymentMethodRules.organizationId),
              eq(paymentMethodRules.organizationId, organizationId),
            )
          : isNull(paymentMethodRules.organizationId),
      );
  }

  /** Blocked by the platform or by this organization (null: the platform's own sales, like packs). */
  async blocked(organizationId: string | null): Promise<Set<PaymentMethod>> {
    return blockedMethods(await this.rowsFor(organizationId), organizationId);
  }

  async list(organizationId: string | null): Promise<PaymentMethodRule[]> {
    if (organizationId) await this.requireOrganization(organizationId);
    return methodRules(await this.rowsFor(organizationId), organizationId);
  }

  async set(
    owner: string | null,
    method: PaymentMethod,
    enabled: boolean,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<PaymentMethodRule[]> {
    if (owner) await this.requireOrganization(owner);
    const where = and(
      owner
        ? eq(paymentMethodRules.organizationId, owner)
        : isNull(paymentMethodRules.organizationId),
      eq(paymentMethodRules.method, method),
    );
    const [existing] = await this.database.db.select().from(paymentMethodRules).where(where);
    if (existing) {
      await this.database.db
        .update(paymentMethodRules)
        .set({ enabled, updatedByUserId: auth.user.id })
        .where(eq(paymentMethodRules.id, existing.id));
    } else {
      await this.database.db
        .insert(paymentMethodRules)
        .values({ organizationId: owner, method, enabled, updatedByUserId: auth.user.id });
    }
    if (existing?.enabled !== enabled) {
      await recordChanges(this.database.db, {
        entity: 'payment_method_rule',
        organizationId: owner,
        userId: auth.user.id,
        changes: [{ key: method, from: { enabled: existing?.enabled ?? true }, to: { enabled } }],
      });
      await this.audit.record({
        action: enabled ? 'payment_method.allowed' : 'payment_method.blocked',
        actorUserId: auth.user.id,
        targetType: 'payment_method',
        ip: meta.ip,
        metadata: { organizationId: owner, method },
      });
    }
    return this.list(owner);
  }

  private async requireOrganization(organizationId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (!row) throw notFound('Organization not found');
  }
}
