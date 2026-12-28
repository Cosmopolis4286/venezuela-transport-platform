import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { BalanceSettlement } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CreateBalanceSettlementDto } from './vehicle-settlements.dto.js';
import { VehicleSettlementsService } from './vehicle-settlements.service.js';

/** Squaring up owner and driver (ADR-329): money, so `finance.manage`. */
@ApiTags('fleet')
@ApiBearerAuth()
@Controller({
  path: 'organizations/:organizationId/vehicles/:vehicleId/balance-settlements',
  version: '1',
})
export class VehicleSettlementsController {
  constructor(private readonly settlements: VehicleSettlementsService) {}

  @Post()
  @RequireOrganizationAccess('finance.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: CreateBalanceSettlementDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BalanceSettlement> {
    return this.settlements.create(access.organization.id, vehicleId, body, auth, meta);
  }

  @Delete(':settlementId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('finance.manage')
  async remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('settlementId', ParseUUIDPipe) settlementId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.settlements.remove(access.organization.id, vehicleId, settlementId, auth, meta);
  }
}
