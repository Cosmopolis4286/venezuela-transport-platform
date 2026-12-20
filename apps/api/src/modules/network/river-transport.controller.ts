import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { RiverTransportSettings } from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { UpdateRiverTransportDto } from './network.dto.js';
import { RiverTransportService } from './river-transport.service.js';

/** Whether boats are on, for the portal's forms (ADR-179). */
@ApiTags('network')
@Controller({ path: 'river-transport', version: '1' })
export class RiverTransportController {
  constructor(private readonly river: RiverTransportService) {}

  @Public()
  @Get()
  settings(): Promise<RiverTransportSettings> {
    return this.river.settings();
  }
}

/** The on/off switch: platform staff who manage the network. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('network.manage')
@Controller({ path: 'admin/river-transport', version: '1' })
export class AdminRiverTransportController {
  constructor(private readonly river: RiverTransportService) {}

  @Get()
  get(): Promise<RiverTransportSettings> {
    return this.river.settings();
  }

  @Put()
  update(
    @Body() body: UpdateRiverTransportDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RiverTransportSettings> {
    return this.river.setEnabled(auth, body.enabled, meta);
  }
}
