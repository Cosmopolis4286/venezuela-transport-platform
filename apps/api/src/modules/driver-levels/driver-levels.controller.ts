import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AdminDriverLevelRow, DriverLevelsConfig, MyDriverLevel } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { ReplaceDriverLevelsDto } from './driver-levels.dto.js';
import { DriverLevelsService } from './driver-levels.service.js';

@ApiTags('driver-levels')
@ApiBearerAuth()
@Controller({ version: '1' })
export class DriverLevelsController {
  constructor(private readonly levels: DriverLevelsService) {}

  /** The independent driver's own level and what the next one asks. */
  @Get('me/driver-level')
  mine(@CurrentAuth() auth: Authenticated): Promise<MyDriverLevel> {
    return this.levels.mine(auth.user.id);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('independents.manage')
@Controller({ path: 'admin/driver-levels', version: '1' })
export class AdminDriverLevelsController {
  constructor(private readonly levels: DriverLevelsService) {}

  @Get()
  current(): Promise<DriverLevelsConfig> {
    return this.levels.current();
  }

  @Put()
  replace(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ReplaceDriverLevelsDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverLevelsConfig> {
    return this.levels.replace(auth, body, meta);
  }

  @Get('drivers')
  drivers(): Promise<AdminDriverLevelRow[]> {
    return this.levels.drivers();
  }
}
