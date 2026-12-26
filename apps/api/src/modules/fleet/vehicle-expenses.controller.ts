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
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { SharedExpenseRef, VehicleExpense } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CreateVehicleExpenseDto, LinkVehicleExpenseDto } from './vehicle-expenses.dto.js';
import { VehicleExpensesService } from './vehicle-expenses.service.js';

/** What the company spends on a vehicle (ADR-290): money, so `finance.*` and not `fleet.*`. */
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

  /** Costs drivers shared on this vehicle that no company cost covers yet (ADR-293). */
  @Get('shared')
  @RequireOrganizationAccess('finance.view')
  shared(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<SharedExpenseRef[]> {
    return this.expenses.shared(access.organization.id, vehicleId);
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

  /** Says a company cost is the same money as a shared one (or not), so it counts once. */
  @Put(':expenseId/covers')
  @RequireOrganizationAccess('finance.manage')
  link(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body() body: LinkVehicleExpenseDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VehicleExpense> {
    return this.expenses.link(
      access.organization.id,
      vehicleId,
      expenseId,
      body.driverExpenseId,
      { coverNote: body.coverNote, notDuplicate: body.notDuplicate },
      auth,
      meta,
    );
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
