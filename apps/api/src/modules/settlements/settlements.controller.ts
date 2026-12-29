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
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { HistoryPageQuery } from '../../common/pagination.dto.js';
import type {
  AdminSettlementSummary,
  DriverDebt,
  DriverDebtReceipt,
  DriverDebtReport,
  DriverDebtReportForReview,
  DriverEarnings,
  DriverMovement,
  DriverPayoutAccount,
  DriverPayoutRun,
  IndependentCommission,
  OrganizationSettlement,
  PartnerEarnings,
  Payout,
  PendingDriverPayout,
  RefundDuePayment,
  SettlementEntry,
  SettlementMonthSummary,
  ScheduledSetting,
  SettingChange,
  SettlementPolicy,
  EmptySeatsSettings,
  PayoutApprovalSettings,
  ReconciliationReport,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  CreatePayoutDto,
  DriverPayoutAccountDto,
  MarkPayoutSentDto,
  RejectDebtReportDto,
  ReportDebtPaymentDto,
  MarkRefundedDto,
  SetIndependentCommissionDto,
  SetEmptySeatsDto,
  SetPayoutApprovalDto,
  SetOrganizationPolicyDto,
  ScheduleSettingDto,
  SettlementEntriesQueryDto,
  SettingsHistoryQueryDto,
  SettlementPolicyDto,
  VoidPayoutDto,
} from './settlements.dto.js';
import {
  DebtPaymentsService,
  type ReceiptFile,
  type ReceiptUpload,
} from './debt-payments.service.js';
import { IndependentPayoutsService } from './independent-payouts.service.js';
import { EmptySeatsSettingsService } from './empty-seats-settings.service.js';
import { PayoutApprovalsService } from './payout-approvals.service.js';
import { TtlCache } from '../../common/ttl-cache.js';
import { ReconciliationService } from './reconciliation.service.js';
import { ScheduledSettingsService } from './scheduled-settings.service.js';
import { SettlementsService } from './settlements.service.js';

/** An operator's balance with the platform, its paid bookings and the payouts it received. */
@ApiTags('settlements')
@ApiBearerAuth()
@RequireOrganizationAccess('finance.view')
@Controller({ path: 'organizations/:organizationId', version: '1' })
export class OrganizationSettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get('settlement')
  settlement(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationSettlement> {
    return this.settlements.settlement(access.organization.id);
  }

  @Get('settlement/entries')
  entries(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: SettlementEntriesQueryDto,
  ): Promise<SettlementEntry[]> {
    return this.settlements.entries(access.organization.id, query.month, query);
  }

  @Get('settlement/entries/summary')
  entriesSummary(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: SettlementEntriesQueryDto,
  ): Promise<SettlementMonthSummary[]> {
    return this.settlements.monthSummary(access.organization.id, query.month);
  }

  @Get('settlement/partners')
  partners(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: SettlementEntriesQueryDto,
  ): Promise<PartnerEarnings[]> {
    return this.settlements.partnerEarnings(access.organization.id, query.month);
  }

  @Get('payouts')
  payouts(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() page: HistoryPageQuery,
  ): Promise<Payout[]> {
    return this.settlements.payouts(access.organization.id, page);
  }
}

/** Platform admins: commissions, payouts to operators and refunds to payers. Money: admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin', version: '1' })
export class AdminSettlementsController {
  constructor(
    private readonly settlements: SettlementsService,
    private readonly scheduledSettings: ScheduledSettingsService,
    private readonly approvals: PayoutApprovalsService,
    private readonly reconciliation: ReconciliationService,
    private readonly emptySeats: EmptySeatsSettingsService,
  ) {}

  /**
   * Compares confirmed payments, earnings and payouts (ADR-213). The comparison scans every payment
   * and earning, so it is kept for a minute: the same for everyone with finance access, and it
   * reports its own `checkedAt`. The e-mail job calls `check()` itself and never sees this copy.
   */
  private readonly reconciliationCache = new TtlCache<ReconciliationReport>(60_000, 1);

  @Get('reconciliation')
  reconcile(): Promise<ReconciliationReport> {
    return this.reconciliationCache.get('now', () => this.reconciliation.check());
  }

  @Get('settlements')
  list(): Promise<AdminSettlementSummary[]> {
    return this.settlements.adminSummaries();
  }

  @Get('organizations/:organizationId/settlement')
  settlement(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<AdminSettlementSummary> {
    return this.settlements.adminSummary(organizationId);
  }

  @Get('organizations/:organizationId/settlement/entries')
  entries(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query() query: SettlementEntriesQueryDto,
  ): Promise<SettlementEntry[]> {
    return this.settlements.entries(organizationId, query.month, query);
  }

  @Get('organizations/:organizationId/settlement/entries/summary')
  entriesSummary(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query() query: SettlementEntriesQueryDto,
  ): Promise<SettlementMonthSummary[]> {
    return this.settlements.monthSummary(organizationId, query.month);
  }

  @Get('organizations/:organizationId/payouts')
  payouts(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query() page: HistoryPageQuery,
  ): Promise<Payout[]> {
    return this.settlements.payouts(organizationId, page);
  }

  @Get('settlement-policy')
  platformPolicy(): Promise<SettlementPolicy> {
    return this.settlements.platformPolicy();
  }

  /** Who changed a commission or refund setting, when and why (ADR-066). */
  @Get('settings-history')
  settingsHistory(@Query() query: SettingsHistoryQueryDto): Promise<SettingChange[]> {
    return this.settlements.settingsHistory(
      {
        organizationId: query.organizationId,
        platformOnly: query.scope === 'platform',
        key: query.key,
      },
      query,
    );
  }

  /** Commission and refund changes waiting for their date (ADR-068). */
  @Get('scheduled-settings')
  scheduled(): Promise<ScheduledSetting[]> {
    return this.scheduledSettings.list();
  }

  @Post('scheduled-settings')
  schedule(
    @Body() body: ScheduleSettingDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ScheduledSetting> {
    return this.scheduledSettings.schedule(body, auth, meta);
  }

  @Delete('scheduled-settings/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelScheduled(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.scheduledSettings.cancel(id, auth, meta);
  }

  @Put('settlement-policy')
  setPlatformPolicy(
    @Body() body: SettlementPolicyDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SettlementPolicy> {
    return this.settlements.setPlatformPolicy(body, auth, meta);
  }

  @Put('organizations/:organizationId/policy')
  setOrganizationPolicy(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: SetOrganizationPolicyDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationSettlement> {
    return this.settlements.setOrganizationPolicy(organizationId, body, auth, meta);
  }

  @Post('organizations/:organizationId/payouts')
  createPayout(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: CreatePayoutDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.settlements.createPayout(organizationId, body, auth, meta);
  }

  @Post('payouts/:payoutId/void')
  @HttpCode(HttpStatus.OK)
  voidPayout(
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Body() body: VoidPayoutDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.approvals.requestVoid(payoutId, body.reason, auth, meta);
  }

  @Post('payouts/:payoutId/void/approve')
  @HttpCode(HttpStatus.OK)
  approveVoid(
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.approvals.approveVoid(payoutId, auth, meta);
  }

  @Post('payouts/:payoutId/void/cancel')
  @HttpCode(HttpStatus.OK)
  cancelVoid(
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.approvals.cancelVoid(payoutId, auth, meta);
  }

  @Post('payouts/:payoutId/approve')
  @HttpCode(HttpStatus.OK)
  approvePayout(
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.approvals.approve(payoutId, auth, meta);
  }

  /** Payouts and void requests waiting for a second finance person (ADR-211). */
  @Get('payouts-awaiting')
  awaitingApproval(): Promise<Payout[]> {
    return this.approvals.awaiting();
  }

  @Get('payout-approval')
  approvalSettings(): Promise<PayoutApprovalSettings> {
    return this.approvals.settings();
  }

  @Put('payout-approval')
  setApprovalSettings(
    @Body() body: SetPayoutApprovalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PayoutApprovalSettings> {
    return this.approvals.setSettings(body, auth, meta);
  }

  /** Default price of an empty seat, as a percentage of the fare (ADR-219). */
  @Get('empty-seats')
  emptySeatsSettings(): Promise<EmptySeatsSettings> {
    return this.emptySeats.settings();
  }

  @Put('empty-seats')
  setEmptySeatsSettings(
    @Body() body: SetEmptySeatsDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<EmptySeatsSettings> {
    return this.emptySeats.setSettings(body, auth, meta);
  }

  @Get('refunds')
  refunds(): Promise<RefundDuePayment[]> {
    return this.settlements.refundsDue(null);
  }

  @Post('refunds/:paymentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRefunded(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() body: MarkRefundedDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.settlements.markRefunded(paymentId, null, body.reference, auth, meta);
  }
}

/** An operator that collects its own payments sends their refunds itself (ADR-027). */
@ApiTags('settlements')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/refunds', version: '1' })
export class OrganizationRefundsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get()
  @RequireOrganizationAccess('finance.manage')
  refunds(@CurrentOrganization() access: OrganizationAccess): Promise<RefundDuePayment[]> {
    return this.settlements.refundsDue(access.organization.id);
  }

  @Post(':paymentId')
  @RequireOrganizationAccess('finance.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRefunded(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() body: MarkRefundedDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.settlements.markRefunded(
      paymentId,
      access.organization.id,
      body.reference,
      auth,
      meta,
    );
  }
}

/** A driver's earnings on routes paid to drivers, and where to pay them (ADR-030). */
@ApiTags('settlements')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
export class DriverEarningsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get('earnings')
  earnings(@CurrentAuth() auth: Authenticated): Promise<DriverEarnings> {
    return this.settlements.driverEarnings(auth.user.id);
  }

  /** What moved the balance, newest first; page back with `before` (ADR-393). */
  @Get('earnings/history')
  history(
    @CurrentAuth() auth: Authenticated,
    @Query() page: HistoryPageQuery,
  ): Promise<DriverMovement[]> {
    return this.settlements.driverHistory(auth.user.id, page);
  }

  @Put('payout-account')
  setPayoutAccount(
    @Body() body: DriverPayoutAccountDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverPayoutAccount> {
    return this.settlements.setPayoutAccount(auth.user.id, body, meta);
  }
}

/** Independent drivers' commission and weekly payouts (ADR-045). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin', version: '1' })
export class AdminIndependentPayoutsController {
  constructor(private readonly payouts: IndependentPayoutsService) {}

  @Get('independent-commission')
  commission(): Promise<IndependentCommission> {
    return this.payouts.commission();
  }

  @Put('independent-commission')
  setCommission(
    @CurrentAuth() auth: Authenticated,
    @Body() body: SetIndependentCommissionDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<IndependentCommission> {
    return this.payouts.setCommission(auth, body.rate, meta, body.reason);
  }

  @Get('driver-payouts/pending')
  pending(): Promise<PendingDriverPayout[]> {
    return this.payouts.pending();
  }

  /** Runs this week's payouts now (they also run by themselves on Monday mornings). */
  @Post('driver-payouts/run')
  @HttpCode(HttpStatus.OK)
  run(): Promise<DriverPayoutRun> {
    return this.payouts.run();
  }

  @Post('payouts/:payoutId/sent')
  @HttpCode(HttpStatus.OK)
  sent(
    @CurrentAuth() auth: Authenticated,
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @Body() body: MarkPayoutSentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Payout> {
    return this.payouts.markSent(auth, payoutId, body.reference, meta);
  }
}

/** Sent to be shown, never cached by the phone or a proxy. */
function sendReceipt(res: Response, file: ReceiptFile): StreamableFile {
  res.set({
    'Content-Type': file.contentType,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  return new StreamableFile(file.stream);
}

/** Independent drivers pay their commission debt and report it (ADR-046). */
@ApiTags('settlements')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
export class DriverDebtsController {
  constructor(private readonly debts: DebtPaymentsService) {}

  @Get('debts')
  list(@CurrentAuth() auth: Authenticated): Promise<DriverDebt[]> {
    return this.debts.debts(auth.user.id);
  }

  /** Confirmed commission payments, as receipts (ADR-143). */
  @Get('debt-receipts')
  receipts(@CurrentAuth() auth: Authenticated): Promise<DriverDebtReceipt[]> {
    return this.debts.receipts(auth.user.id);
  }

  /** The proof of a reported transfer (multipart field `file`: JPG, PNG or PDF), ADR-162. */
  @Put('debt-payments/:reportId/receipt')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  attachReceipt(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @UploadedFile() file: ReceiptUpload | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverDebtReport> {
    return this.debts.attachReceipt(auth, reportId, file, meta);
  }

  @Get('debt-payments/:reportId/receipt')
  async receiptFile(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendReceipt(res, await this.debts.receiptFile(auth.user.id, reportId));
  }

  @Post('debt-payments')
  @HttpCode(HttpStatus.OK)
  report(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ReportDebtPaymentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverDebt[]> {
    return this.debts.report(auth, body, meta);
  }
}

/** Finance: commission payments drivers reported (ADR-046). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/driver-debt-reports', version: '1' })
export class AdminDebtReportsController {
  constructor(private readonly debts: DebtPaymentsService) {}

  @Get()
  list(): Promise<DriverDebtReportForReview[]> {
    return this.debts.waiting();
  }

  @Get(':reportId/receipt')
  async receiptFile(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendReceipt(res, await this.debts.receiptFile(null, reportId));
  }

  @Post(':reportId/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverDebtReport> {
    return this.debts.confirm(auth, reportId, meta);
  }

  @Post(':reportId/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: RejectDebtReportDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverDebtReport> {
    return this.debts.reject(auth, reportId, body.reason, meta);
  }
}
