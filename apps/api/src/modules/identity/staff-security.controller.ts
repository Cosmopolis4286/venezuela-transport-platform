import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { StaffSecuritySettings } from '@vtp/shared-types';
import { IsBoolean } from 'class-validator';
import { CurrentAuth, ReqMeta } from './auth.decorators.js';
import { RequirePlatformPermission } from './platform-role.guard.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';
import { StaffMfaPolicyService } from './staff-mfa-policy.service.js';

class StaffSecurityDto {
  @IsBoolean()
  mfaRequired!: boolean;
}

/** Admins decide whether platform staff must use two-step verification (ADR-368). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('staff.manage')
@Controller({ path: 'admin/staff-security', version: '1' })
export class StaffSecurityController {
  constructor(private readonly policy: StaffMfaPolicyService) {}

  @Get()
  settings(): Promise<StaffSecuritySettings> {
    return this.policy.settings();
  }

  @Put()
  set(
    @CurrentAuth() auth: Authenticated,
    @Body() body: StaffSecurityDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StaffSecuritySettings> {
    return this.policy.setRequired(body.mfaRequired, auth, meta);
  }
}
