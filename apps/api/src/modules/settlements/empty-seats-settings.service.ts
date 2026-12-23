import { HttpStatus, Injectable } from '@nestjs/common';
import { EMPTY_SEATS_MAX_PERCENT, EMPTY_SEATS_MIN_PERCENT } from '@vtp/shared-types';
import type { EmptySeatsSettings } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { defaultEmptySeatsPercent, isEmptySeatsPercent } from '../bookings/empty-seats.js';
import { platformSettings } from './settlements.schema.js';

/** The platform's default price of an empty seat a passenger pays for (ADR-219). */
@Injectable()
export class EmptySeatsSettingsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async settings(): Promise<EmptySeatsSettings> {
    return { percent: await defaultEmptySeatsPercent(this.database.db) };
  }

  async setSettings(
    input: EmptySeatsSettings,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<EmptySeatsSettings> {
    if (!isEmptySeatsPercent(input.percent)) {
      throw new ApiException(
        'VALIDATION_FAILED',
        `The percentage must be a whole number from ${EMPTY_SEATS_MIN_PERCENT} to ${EMPTY_SEATS_MAX_PERCENT}`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const before = await this.settings();
    await this.database.db
      .update(platformSettings)
      .set({ emptySeatsPercent: input.percent, updatedByUserId: auth.user.id })
      .where(eq(platformSettings.id, 1));
    await this.audit.record({
      action: 'booking.empty_seats_settings',
      actorUserId: auth.user.id,
      targetType: 'platform_settings',
      ip: meta.ip,
      metadata: { before: before.percent, after: input.percent },
    });
    return this.settings();
  }
}
