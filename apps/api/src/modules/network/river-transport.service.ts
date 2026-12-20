import { Injectable } from '@nestjs/common';
import type { RiverTransportSettings } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { isRiverTransportEnabled } from './river-transport.js';

@Injectable()
export class RiverTransportService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async settings(): Promise<RiverTransportSettings> {
    return { enabled: await isRiverTransportEnabled(this.database.db) };
  }

  /** Turns boats on or off; recorded in the audit log. Existing boat data is kept, just hidden. */
  async setEnabled(
    auth: Authenticated,
    enabled: boolean,
    meta: RequestMeta,
  ): Promise<RiverTransportSettings> {
    await this.database.db
      .update(platformSettings)
      .set({ riverTransportEnabled: enabled, updatedByUserId: auth.user.id })
      .where(eq(platformSettings.id, 1));
    await this.audit.record({
      action: enabled ? 'river_transport.enabled' : 'river_transport.disabled',
      actorUserId: auth.user.id,
      targetType: 'platform_settings',
      ip: meta.ip,
    });
    return { enabled };
  }
}
