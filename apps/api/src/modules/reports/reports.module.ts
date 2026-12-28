import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AdminOverviewService } from './admin-overview.service.js';
import {
  AdminMetricsController,
  AdminOverviewController,
  DriverAccountsController,
  OrganizationReportsController,
} from './reports.controller.js';
import { DriverBalanceDigestService } from './driver-balance-digest.service.js';
import { ProfitabilityDigestService } from './profitability-digest.service.js';
import { ReportsService } from './reports.service.js';

/** Read-only reports: operators' sales and occupancy, platform metrics. Owns only the weekly profitability note log. */
@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [
    OrganizationReportsController,
    DriverAccountsController,
    AdminMetricsController,
    AdminOverviewController,
  ],
  providers: [
    ReportsService,
    ProfitabilityDigestService,
    DriverBalanceDigestService,
    AdminOverviewService,
  ],
  exports: [ReportsService],
})
export class ReportsModule {}
