import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminCollectionRequestsController,
  OrganizationCollectionRequestsController,
} from './collection-requests.controller.js';
import { CollectionRequestsService } from './collection-requests.service.js';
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
import { EmptySeatsSettingsService } from './empty-seats-settings.service.js';
import { PayoutApprovalsService } from './payout-approvals.service.js';
import { ReconciliationService } from './reconciliation.service.js';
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
    OrganizationCollectionRequestsController,
    AdminCollectionRequestsController,
  ],
  providers: [
    SettlementsService,
    PayoutApprovalsService,
    EmptySeatsSettingsService,
    ReconciliationService,
    IndependentPayoutsService,
    DebtPaymentsService,
    ScheduledSettingsService,
    CollectionRequestsService,
  ],
  exports: [IndependentPayoutsService, ScheduledSettingsService, DebtPaymentsService],
})
export class SettlementsModule {}
