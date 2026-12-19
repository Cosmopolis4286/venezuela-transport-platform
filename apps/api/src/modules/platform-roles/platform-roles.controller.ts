import { Body, Controller, Get, Param, ParseEnumPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PLATFORM_ROLES, type PlatformRole, type PlatformRoleSetting } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { SetRolePermissionsDto } from './platform-roles.dto.js';
import { PlatformRolesService } from './platform-roles.service.js';

/** Admins see and edit what each platform role may do (ADR-154). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('staff.manage')
@Controller({ path: 'admin/platform-roles', version: '1' })
export class PlatformRolesController {
  constructor(private readonly roles: PlatformRolesService) {}

  @Get()
  list(): PlatformRoleSetting[] {
    return this.roles.list();
  }

  @Put(':role')
  set(
    @CurrentAuth() auth: Authenticated,
    @Param('role', new ParseEnumPipe(PLATFORM_ROLES)) role: PlatformRole,
    @Body() body: SetRolePermissionsDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PlatformRoleSetting[]> {
    return this.roles.set(auth, role, body.permissions, meta);
  }
}
