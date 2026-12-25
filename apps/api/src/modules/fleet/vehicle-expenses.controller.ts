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
import type { VehicleExpense } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CreateVehicleExpenseDto } from './vehicle-expenses.dto.js';
import { VehicleExpensesService } from './vehicle-expenses.service.js';

/** What the company spends on a vehicle (ADR-289): money, so `finance.*` and not `fleet.*`. */
@ApiTags('fleet')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/vehicles/:vehicleId/expenses', version: '1' })
export class VehicleExpensesController {
  constructor(private readonly expenses: VehicleExpensesService) {}

  @Get()
  @RequireOrganizationAccess('finance.view')
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleExpense[]> {
    return this.expenses.list(access.organization.id, vehicleId);
  }

  @Post()
  @RequireOrganizationAccess('finance.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Body() body: CreateVehicleExpenseDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleExpense> {
    return this.expenses.create(access.organization.id, vehicleId, body, auth, meta);
  }

  @Delete(':expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('finance.manage')
  async remove(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.expenses.remove(access.organization.id, vehicleId, expenseId, auth, meta);
  }
}
