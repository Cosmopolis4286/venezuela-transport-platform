import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AdminMetricsController, OrganizationReportsController } from './reports.controller.js';
import { ProfitabilityDigestService } from './profitability-digest.service.js';
import { ReportsService } from './reports.service.js';

/** Read-only reports: operators' sales and occupancy, platform metrics. Owns only the weekly profitability note log. */
@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [OrganizationReportsController, AdminMetricsController],
  providers: [ReportsService, ProfitabilityDigestService],
})
export class ReportsModule {}
