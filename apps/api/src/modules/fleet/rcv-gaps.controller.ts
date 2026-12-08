import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { RcvGap } from '@vtp/shared-types';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import { RcvGapsService } from './rcv-gaps.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('organizations.view')
@Controller({ path: 'admin/vehicles', version: '1' })
export class RcvGapsController {
  constructor(private readonly gaps: RcvGapsService) {}

  /** Vehicles that take no rides until their RCV policy is registered or renewed. */
  @Get('rcv-gaps')
  list(): Promise<RcvGap[]> {
    return this.gaps.list();
  }
}
