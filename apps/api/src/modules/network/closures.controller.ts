import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ScheduleClosure } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { ClosuresService } from './closures.service.js';
import { CreateClosureDto } from './network.dto.js';

/** Days a route, or one of its departures, does not run (holidays, closed roads; ADR-085). */
@ApiTags('network')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/routes/:routeId/closures', version: '1' })
export class ClosuresController {
  constructor(private readonly closures: ClosuresService) {}

  @Get()
  @RequireOrganizationAccess()
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
  ): Promise<ScheduleClosure[]> {
    return this.closures.list(access, routeId);
  }

  @Post()
  @RequireOrganizationAccess('routes.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
    @Body() body: CreateClosureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ScheduleClosure> {
    return this.closures.create(access, routeId, body, auth, meta);
  }

  @Delete(':closureId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('routes.manage')
  remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('routeId', ParseUUIDPipe) routeId: string,
    @Param('closureId', ParseUUIDPipe) closureId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.closures.remove(access, routeId, closureId, auth, meta);
  }
}
