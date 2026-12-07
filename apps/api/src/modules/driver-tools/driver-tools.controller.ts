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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  DriverExpense,
  MaintenanceItem,
  MaintenanceOverview,
  ProfitSummary,
} from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import {
  CreateExpenseDto,
  CreateMaintenanceDto,
  MaintenanceDoneDto,
  ProfitQueryDto,
  SetOdometerDto,
} from './driver-tools.dto.js';
import { DriverToolsService } from './driver-tools.service.js';

/** A driver's own expenses, profit and maintenance reminders (ADR-075). Private to them. */
@ApiTags('driver-tools')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
export class DriverToolsController {
  constructor(private readonly tools: DriverToolsService) {}

  @Get('profit')
  profit(
    @CurrentAuth() auth: Authenticated,
    @Query() query: ProfitQueryDto,
  ): Promise<ProfitSummary> {
    return this.tools.profit(auth.user.id, query.from, query.to);
  }

  @Post('expenses')
  addExpense(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateExpenseDto,
  ): Promise<DriverExpense> {
    return this.tools.addExpense(auth.user.id, body);
  }

  @Delete('expenses/:expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteExpense(
    @CurrentAuth() auth: Authenticated,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
  ): Promise<void> {
    return this.tools.deleteExpense(auth.user.id, expenseId);
  }

  @Get('maintenance')
  maintenance(@CurrentAuth() auth: Authenticated): Promise<MaintenanceOverview> {
    return this.tools.maintenance(auth.user.id);
  }

  @Post('maintenance')
  addMaintenance(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateMaintenanceDto,
  ): Promise<MaintenanceItem> {
    return this.tools.addMaintenance(auth.user.id, body);
  }

  @Post('maintenance/:itemId/done')
  @HttpCode(HttpStatus.OK)
  markDone(
    @CurrentAuth() auth: Authenticated,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: MaintenanceDoneDto,
  ): Promise<MaintenanceItem> {
    return this.tools.markDone(auth.user.id, itemId, body);
  }

  @Delete('maintenance/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteMaintenance(
    @CurrentAuth() auth: Authenticated,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<void> {
    return this.tools.deleteMaintenance(auth.user.id, itemId);
  }

  @Put('odometer')
  setOdometer(
    @CurrentAuth() auth: Authenticated,
    @Body() body: SetOdometerDto,
  ): Promise<MaintenanceOverview> {
    return this.tools.setOdometer(auth.user.id, body.km);
  }
}
