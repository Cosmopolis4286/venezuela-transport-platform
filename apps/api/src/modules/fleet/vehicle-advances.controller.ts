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
import type { RecentDriver, VehicleAdvance } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CreateVehicleAdvanceDto } from './vehicle-advances.dto.js';
import { VehicleAdvancesService } from './vehicle-advances.service.js';

/** What the company handed a vehicle's drivers ahead of their share (ADR-328): money, `finance.*`. */
@ApiTags('fleet')
@ApiBearerAuth()
@Controller({
  path: 'organizations/:organizationId/vehicles/:vehicleId/driver-advances',
  version: '1',
})
export class VehicleAdvancesController {
  constructor(private readonly advances: VehicleAdvancesService) {}

  @Get()
  @RequireOrganizationAccess('finance.view')
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleAdvance[]> {
    return this.advances.list(access.organization.id, vehicleId);
  }

  /** Who can be picked as the receiver of a vale: drivers of the company's recent trips. */
  @Get('drivers')
  @RequireOrganizationAccess('finance.view')
  drivers(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<RecentDriver[]> {
    return this.advances.recentDrivers(access.organization.id, vehicleId);
  }

  @Post()
  @RequireOrganizationAccess('finance.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: CreateVehicleAdvanceDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleAdvance> {
    return this.advances.create(access.organization.id, vehicleId, body, auth, meta);
  }

  @Delete(':advanceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('finance.manage')
  async remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('advanceId', ParseUUIDPipe) advanceId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.advances.remove(access.organization.id, vehicleId, advanceId, auth, meta);
  }
}
