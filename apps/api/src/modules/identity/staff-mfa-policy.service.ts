import { Injectable } from '@nestjs/common';
import type { StaffSecuritySettings } from '@vtp/shared-types';
import { and, count, eq, isNotNull } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { users } from './identity.schema.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

/** How long an instance remembers the setting; another instance's change shows within this. */
const CACHE_MS = 10_000;

/**
 * Whether platform staff must have two-step verification (ADR-369). An admin turns it on or off
 * in the roles screen; it is off by default (the pilot does not use it). It can only be on when the
 * server can encrypt the secrets (`MFA_ENCRYPTION_KEY`).
 */
@Injectable()
export class StaffMfaPolicyService {
  private cached: { value: boolean; at: number } | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  private available(): boolean {
    return this.config.get('MFA_ENCRYPTION_KEY') !== '';
  }

  /** Read on every authenticated request of platform staff without it, so it is cached briefly. */
  async required(): Promise<boolean> {
    if (!this.available()) return false;
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const [row] = await this.database.db
      .select({ value: platformSettings.staffMfaRequired })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    this.cached = { value: row?.value ?? false, at: Date.now() };
    return this.cached.value;
  }

  async settings(): Promise<StaffSecuritySettings> {
    const [row] = await this.database.db
      .select({ value: platformSettings.staffMfaRequired })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const staff = isNotNull(users.platformRole);
    const [total] = await this.database.db.select({ n: count() }).from(users).where(staff);
    const [withMfa] = await this.database.db
      .select({ n: count() })
      .from(users)
      .where(and(staff, isNotNull(users.mfaEnabledAt)));
    return {
      mfaRequired: row?.value ?? false,
      mfaAvailable: this.available(),
      staffWithMfa: withMfa?.n ?? 0,
      staffTotal: total?.n ?? 0,
    };
  }

  async setRequired(
    required: boolean,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<StaffSecuritySettings> {
    // The admin who requires it must already have it, or they would lock themselves out.
    if (required && !auth.user.mfaEnabledAt) {
      throw ApiException.conflict(
        'Turn on your own two-step verification first',
        'MFA_ADMIN_FIRST',
      );
    }
    const before = await this.settings();
    await this.database.db
      .update(platformSettings)
      .set({ staffMfaRequired: required, updatedByUserId: auth.user.id })
      .where(eq(platformSettings.id, 1));
    this.cached = null;
    await this.audit.record({
      action: 'auth.staff_mfa_policy',
      actorUserId: auth.user.id,
      targetType: 'platform_settings',
      ip: meta.ip,
      metadata: { before: before.mfaRequired, after: required },
    });
    return this.settings();
  }
}
