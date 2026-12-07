import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminDebtReportsController,
  AdminIndependentPayoutsController,
  AdminSettlementsController,
  DriverDebtsController,
  DriverEarningsController,
  OrganizationRefundsController,
  OrganizationSettlementsController,
} from './settlements.controller.js';
import { DebtPaymentsService } from './debt-payments.service.js';
import { IndependentPayoutsService } from './independent-payouts.service.js';
import { ScheduledSettingsService } from './scheduled-settings.service.js';
import { SettlementsService } from './settlements.service.js';

/**
 * Settlements (ADR-018, step 4): what each paid booking earns its operator, commissions, payouts
 * and the refund queue. Earnings are written by `PaymentsService` through `recordEarning`.
 */
@Module({
  imports: [IdentityModule, AuditModule, OrganizationsModule],
  controllers: [
    OrganizationSettlementsController,
    OrganizationRefundsController,
    AdminSettlementsController,
    AdminIndependentPayoutsController,
    AdminDebtReportsController,
    DriverEarningsController,
    DriverDebtsController,
  ],
  providers: [
    SettlementsService,
    IndependentPayoutsService,
    DebtPaymentsService,
    ScheduledSettingsService,
  ],
  exports: [IndependentPayoutsService, ScheduledSettingsService, DebtPaymentsService],
})
export class SettlementsModule {}
