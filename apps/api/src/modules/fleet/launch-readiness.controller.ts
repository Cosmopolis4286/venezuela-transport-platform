import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { LaunchReadiness } from '@vtp/shared-types';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import { LaunchReadinessService } from './launch-readiness.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('organizations.view')
@Controller({ path: 'admin/launch-readiness', version: '1' })
export class LaunchReadinessController {
  constructor(private readonly readiness: LaunchReadinessService) {}

  /** What is still missing before opening cars and motorcycles on a suburban zone. */
  @Get()
  check(): Promise<LaunchReadiness> {
    return this.readiness.check();
  }
}
