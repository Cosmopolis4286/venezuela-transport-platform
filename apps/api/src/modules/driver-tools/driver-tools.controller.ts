import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  DriverExpense,
  ExpenseTrip,
  MaintenanceItem,
  MaintenanceOverview,
  OwnRide,
  ProfitSummary,
} from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import {
  CreateExpenseDto,
  SetExpenseSharingDto,
  CreateMaintenanceDto,
  CreateOwnRideDto,
  MaintenanceDoneDto,
  ProfitQueryDto,
  SetOdometerDto,
  UpdateMaintenanceDto,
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

  /** The driver's recent departures, to attach a cost to (ADR-199). */
  @Get('expenses/trips')
  expenseTrips(@CurrentAuth() auth: Authenticated): Promise<ExpenseTrip[]> {
    return this.tools.expenseTrips(auth.user.id);
  }

  /** Show or hide a cost from the organization that runs its departure (ADR-199). */
  @Put('expenses/:expenseId/sharing')
  setSharing(
    @CurrentAuth() auth: Authenticated,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body() body: SetExpenseSharingDto,
  ): Promise<DriverExpense> {
    return this.tools.setSharing(auth.user.id, expenseId, body.shared);
  }

  /** A ride or sale done outside the platform: private to the driver (ADR-198). */
  @Post('own-rides')
  @HttpCode(HttpStatus.OK)
  addOwnRide(@CurrentAuth() auth: Authenticated, @Body() body: CreateOwnRideDto): Promise<OwnRide> {
    return this.tools.addOwnRide(auth.user.id, body);
  }

  @Delete('own-rides/:rideId')
  @HttpCode(HttpStatus.NO_CONTENT)
  voidOwnRide(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
  ): Promise<void> {
    return this.tools.voidOwnRide(auth.user.id, rideId);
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

  @Patch('maintenance/:itemId')
  updateMaintenance(
    @CurrentAuth() auth: Authenticated,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: UpdateMaintenanceDto,
  ): Promise<MaintenanceItem> {
    return this.tools.updateMaintenance(auth.user.id, itemId, body);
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
