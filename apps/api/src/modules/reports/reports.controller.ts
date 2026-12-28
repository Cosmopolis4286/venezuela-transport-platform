import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  AdminOverview,
  FareSuggestionReport,
  OccupancyReport,
  OrganizationReliability,
  PlatformMetrics,
  ProfitabilityReport,
  DayClose,
  DriverVehicleAccount,
  VehicleBalance,
  PunctualityReport,
  SalesReport,
  UnitProfitabilityReport,
} from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import {
  RequirePlatformPermission,
  RequirePlatformStaff,
} from '../identity/platform-role.guard.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { AdminOverviewService } from './admin-overview.service.js';
import { todayInVenezuela } from '@vtp/shared-types';
import { DayCloseQueryDto, ReportRangeQueryDto } from './reports.dto.js';
import { reportRange, ReportsService } from './reports.service.js';

/** An operator's sales (money: `finance.view`) and occupancy (`bookings.view`). */
@ApiTags('reports')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/reports', version: '1' })
export class OrganizationReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('sales')
  @RequireOrganizationAccess('finance.view')
  sales(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ReportRangeQueryDto,
  ): Promise<SalesReport> {
    return this.reports.sales(access.organization.id, reportRange(query.from, query.to));
  }

  @Get('reliability')
  @RequireOrganizationAccess('reports.view')
  reliability(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationReliability> {
    return this.reports.reliability(access.organization.id);
  }

  /** Schedule against what the drivers marked, by route and stop (ADR-157). */
  @Get('punctuality')
  @RequireOrganizationAccess('reports.view')
  punctuality(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ReportRangeQueryDto,
  ): Promise<PunctualityReport> {
    return this.reports.punctuality(access.organization.id, reportRange(query.from, query.to));
  }

  /** Earnings against the costs drivers chose to share, departure by departure (ADR-199). */
  @Get('profitability')
  @RequireOrganizationAccess('finance.view')
  profitability(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ReportRangeQueryDto,
  ): Promise<ProfitabilityReport> {
    return this.reports.profitability(access.organization.id, reportRange(query.from, query.to));
  }

  /** One day, vehicle by vehicle: sales, cash, parcels and costs together (ADR-318). */
  @Get('day-close')
  @RequireOrganizationAccess('finance.view')
  dayClose(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: DayCloseQueryDto,
  ): Promise<DayClose> {
    return this.reports.dayClose(access.organization.id, query.date ?? todayInVenezuela());
  }

  /**
   * Where one vehicle's driver account stands today, carried days included, without closing the
   * whole company's day (ADR-333). `split` is null when the vehicle has no sharing rule.
   */
  @Get('vehicle-balance/:vehicleId')
  @RequireOrganizationAccess('finance.view')
  vehicleBalance(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VehicleBalance> {
    return this.reports.vehicleBalance(access.organization.id, vehicleId);
  }

  /** Earnings against company and shared costs, vehicle by vehicle (ADR-290). */
  @Get('unit-profitability')
  @RequireOrganizationAccess('finance.view')
  unitProfitability(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ReportRangeQueryDto,
  ): Promise<UnitProfitabilityReport> {
    return this.reports.unitProfitability(
      access.organization.id,
      reportRange(query.from, query.to),
    );
  }

  /** Break-even fare per route from shared costs and kilometers (ADR-200). */
  @Get('fare-suggestions')
  @RequireOrganizationAccess('finance.view')
  fareSuggestions(
    @CurrentOrganization() access: OrganizationAccess,
  ): Promise<FareSuggestionReport> {
    return this.reports.fareSuggestions(access.organization.id);
  }

  @Get('occupancy')
  @RequireOrganizationAccess('reports.view')
  occupancy(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ReportRangeQueryDto,
  ): Promise<OccupancyReport> {
    return this.reports.occupancy(access.organization.id, reportRange(query.from, query.to));
  }
}

/** Platform admins: the whole platform in a range. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('metrics.view')
@Controller({ path: 'admin/metrics', version: '1' })
export class AdminMetricsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  metrics(@Query() query: ReportRangeQueryDto): Promise<PlatformMetrics> {
    return this.reports.platform(reportRange(query.from, query.to));
  }
}

/**
 * The staff home in one read (ADR-283): any platform role may open it, and gets only the queues
 * and figures its permissions allow.
 */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformStaff()
@Controller({ path: 'admin/overview', version: '1' })
export class AdminOverviewController {
  constructor(private readonly overview: AdminOverviewService) {}

  @Get()
  get(@CurrentAuth() auth: Authenticated): Promise<AdminOverview> {
    return this.overview.overview(auth.user.platformRole!);
  }
}

/** The driver's own view of the accounts of the vehicles they drive (ADR-340). */
@ApiTags('reports')
@ApiBearerAuth()
@Controller({ path: 'me/vehicle-accounts', version: '1' })
export class DriverAccountsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  accounts(@CurrentAuth() auth: Authenticated): Promise<DriverVehicleAccount[]> {
    return this.reports.driverAccounts(auth.user.id);
  }
}
