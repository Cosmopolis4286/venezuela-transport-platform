import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { SplitRule } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { SetSplitRuleDto } from './vehicle-split.dto.js';
import { VehicleSplitService } from './vehicle-split.service.js';

/** How a vehicle's net is shared between owner and driver (ADR-327): money, so `finance.*`. */
@ApiTags('fleet')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/vehicles/:vehicleId/split-rule', version: '1' })
export class VehicleSplitController {
  constructor(private readonly split: VehicleSplitService) {}

  /** The vehicle's rule; null when it has none. */
  @Get()
  @RequireOrganizationAccess('finance.view')
  get(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<SplitRule | null> {
    return this.split.get(access.organization.id, vehicleId);
  }

  @Put()
  @RequireOrganizationAccess('finance.manage')
  set(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: SetSplitRuleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SplitRule> {
    return this.split.set(access.organization.id, vehicleId, body, auth, meta);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('finance.manage')
  async remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.split.remove(access.organization.id, vehicleId, auth, meta);
  }
}
