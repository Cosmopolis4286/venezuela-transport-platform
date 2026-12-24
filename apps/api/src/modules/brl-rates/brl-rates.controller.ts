import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { BrlRate, BrlSyncResult } from '@vtp/shared-types';
import { Public } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import { BrlRatesService } from './brl-rates.service.js';

/** The official real rate in force (public): PIX amounts are worked out with it (ADR-227). */
@ApiTags('payments')
@Controller({ path: 'exchange-rates/official-brl', version: '1' })
export class OfficialBrlRateController {
  constructor(private readonly rates: BrlRatesService) {}

  @Public()
  @Get()
  async current(): Promise<{ rate: BrlRate | null }> {
    return { rate: await this.rates.current() };
  }
}

/** Staff see the saved rates and fetch the real rate now instead of waiting for the job. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/fiscal/brl-rates', version: '1' })
export class BrlRatesAdminController {
  constructor(private readonly rates: BrlRatesService) {}

  @Get()
  list(): Promise<BrlRate[]> {
    return this.rates.list();
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  sync(): Promise<BrlSyncResult> {
    return this.rates.sync();
  }
}
