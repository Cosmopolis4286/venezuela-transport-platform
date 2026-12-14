import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { BcvRate, BcvSyncResult } from '@vtp/shared-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { AuditService } from '../audit/audit.service.js';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { BcvRatesService } from './bcv-rates.service.js';

/** The BCV rate in force (public): bolívar prices are worked out with it (ADR-048). */
@ApiTags('payments')
@Controller({ path: 'exchange-rates/official', version: '1' })
export class OfficialRateController {
  constructor(private readonly rates: BcvRatesService) {}

  @Public()
  @Get()
  async current(): Promise<{ rate: BcvRate | null }> {
    return { rate: await this.rates.current() };
  }
}

class BcvSyncDto {
  @IsOptional()
  @IsBoolean()
  replaceManual?: boolean;
}

/** Staff fetch the BCV rate now instead of waiting for the job. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/fiscal/bcv-rates/sync', version: '1' })
export class BcvSyncController {
  constructor(
    private readonly rates: BcvRatesService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async sync(
    @Body() body: BcvSyncDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BcvSyncResult> {
    const replaceManual = body?.replaceManual === true;
    const result = await this.rates.sync(new Date(), { replaceManual, userId: auth.user.id });
    if (replaceManual && result.ok) {
      await this.audit.record({
        action: 'fiscal.bcv_rate_manual_replaced',
        actorUserId: auth.user.id,
        targetType: 'bcv_rate',
        ip: meta.ip,
        metadata: { date: result.rate?.date, unitsPerUsd: result.rate?.unitsPerUsd },
      });
    }
    return result;
  }
}
