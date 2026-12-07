import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  COMMISSION_PATTERN,
  MAX_SCHEDULE_DAYS,
  MIN_SCHEDULE_MINUTES,
  type RefundTier,
  type ScheduledSetting,
  type ScheduleSettingRequest,
} from '@vtp/shared-types';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { normalizeRate, policyFor } from './ledger.js';
import { applyDueSettings } from './scheduled-settings.js';
import { checkTiers } from './settlements.service.js';
import { platformSettings, scheduledSettings } from './settlements.schema.js';

const SWEEP_EVERY_MS = 5 * 60_000;
const fullName = sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`;

/**
 * Commission and refund changes set to start on a date (ADR-068). The readers of the policy apply
 * what is due before they price anything; this service creates, lists and cancels them, and a
 * periodic sweep applies them even when nobody is buying, so the history and the screens catch up.
 */
@Injectable()
export class ScheduledSettingsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ScheduledSettingsService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.sweep().catch((error: unknown) =>
        this.logger.error(`Scheduled settings sweep failed: ${(error as Error).message}`),
      );
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  sweep(now = new Date()): Promise<number> {
    return applyDueSettings(this.database.db, now);
  }

  async schedule(
    input: ScheduleSettingRequest,
    auth: Authenticated,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<ScheduledSetting> {
    const from = new Date(input.effectiveFrom);
    if (Number.isNaN(from.getTime()))
      throw invalid('Use a date and time such as 2027-01-01T00:00:00-04:00');
    if (from.getTime() < now.getTime() + MIN_SCHEDULE_MINUTES * 60_000) {
      throw invalid(`It must start at least ${MIN_SCHEDULE_MINUTES} minutes from now`);
    }
    if (from.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 86_400_000) {
      throw invalid(`It must start within ${MAX_SCHEDULE_DAYS} days`);
    }
    const value = this.checkValue(input);
    if (input.organizationId) {
      const [org] = await this.database.db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, input.organizationId));
      if (!org) throw new ApiException('NOT_FOUND', 'Organization not found', HttpStatus.NOT_FOUND);
    }
    const [row] = await this.database.db
      .insert(scheduledSettings)
      .values({
        organizationId: input.organizationId ?? null,
        key: input.key,
        value: value === null ? null : JSON.stringify(value),
        reason: input.reason?.trim() || null,
        effectiveFrom: from,
        createdByUserId: auth.user.id,
      })
      .returning({ id: scheduledSettings.id });
    await this.audit.record({
      action: 'settlement.setting_scheduled',
      actorUserId: auth.user.id,
      targetType: input.organizationId ? 'organization' : 'platform_settings',
      targetId: input.organizationId ?? '1',
      ip: meta.ip,
      metadata: { key: input.key, value, effectiveFrom: from.toISOString() },
    });
    const [created] = (await this.list()).filter((s) => s.id === row!.id);
    return created!;
  }

  /** Pending changes, soonest first (what is already due is applied first). */
  async list(): Promise<ScheduledSetting[]> {
    await applyDueSettings(this.database.db);
    const rows = await this.database.db
      .select({ s: scheduledSettings, orgName: organizations.legalName, author: fullName })
      .from(scheduledSettings)
      .leftJoin(organizations, eq(organizations.id, scheduledSettings.organizationId))
      .leftJoin(users, eq(users.id, scheduledSettings.createdByUserId))
      .where(and(isNull(scheduledSettings.appliedAt), isNull(scheduledSettings.cancelledAt)))
      .orderBy(asc(scheduledSettings.effectiveFrom));
    const [platform] = await this.database.db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const policies = new Map<string, Awaited<ReturnType<typeof policyFor>>>();
    const out: ScheduledSetting[] = [];
    for (const { s, orgName, author } of rows) {
      let current: unknown;
      if (s.organizationId) {
        if (!policies.has(s.organizationId)) {
          policies.set(s.organizationId, await policyFor(this.database.db, s.organizationId));
        }
        const p = policies.get(s.organizationId)!;
        current =
          s.key === 'commission_rate'
            ? p.commissionOverride
            : s.key === 'refund_tiers'
              ? p.refundTiersOverride
              : p.suburbanRefundTiers;
      } else {
        current =
          s.key === 'commission_rate'
            ? platform!.commissionRate
            : s.key === 'refund_tiers'
              ? platform!.refundTiers
              : platform!.suburbanRefundTiers;
      }
      out.push({
        id: s.id,
        organization: s.organizationId ? { id: s.organizationId, name: orgName ?? '' } : null,
        key: s.key as ScheduledSetting['key'],
        value: s.value === null ? null : (JSON.parse(s.value) as unknown),
        current,
        reason: s.reason,
        effectiveFrom: s.effectiveFrom.toISOString(),
        createdBy: s.createdByUserId ? { id: s.createdByUserId, name: author ?? '' } : null,
        createdAt: s.createdAt.toISOString(),
      });
    }
    return out;
  }

  async cancel(id: string, auth: Authenticated, meta: RequestMeta): Promise<void> {
    await applyDueSettings(this.database.db);
    const cancelled = await this.database.db
      .update(scheduledSettings)
      .set({ cancelledAt: new Date(), cancelledByUserId: auth.user.id })
      .where(
        and(
          eq(scheduledSettings.id, id),
          isNull(scheduledSettings.appliedAt),
          isNull(scheduledSettings.cancelledAt),
        ),
      )
      .returning({ key: scheduledSettings.key, organizationId: scheduledSettings.organizationId });
    if (!cancelled.length) {
      throw ApiException.conflict(
        'That change already applied or was cancelled',
        'SCHEDULED_SETTING_CLOSED',
      );
    }
    await this.audit.record({
      action: 'settlement.setting_schedule_cancelled',
      actorUserId: auth.user.id,
      targetType: cancelled[0]!.organizationId ? 'organization' : 'platform_settings',
      targetId: cancelled[0]!.organizationId ?? '1',
      ip: meta.ip,
      metadata: { key: cancelled[0]!.key, scheduledSettingId: id },
    });
  }

  /** The value to store, or a 400 saying what is wrong. */
  private checkValue(input: ScheduleSettingRequest): string | RefundTier[] | null {
    const own = input.organizationId !== undefined;
    if (input.key === 'suburban_refund_tiers' && own) {
      throw invalid("Suburban refund tiers are the platform's only");
    }
    if (input.value === null) {
      if (!own) throw invalid('Only an operator can go back to the platform value');
      return null;
    }
    if (input.key === 'commission_rate') {
      if (typeof input.value !== 'string' || !COMMISSION_PATTERN.test(input.value)) {
        throw invalid('Use a percentage from 0 to 100');
      }
      return normalizeRate(input.value);
    }
    if (!Array.isArray(input.value)) throw invalid('Use a list of refund tiers');
    return checkTiers(input.value);
  }
}

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
