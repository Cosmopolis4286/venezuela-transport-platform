import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  COMMISSION_PATTERN,
  CURRENCIES,
  MAX_REFUND_TIERS,
  MAX_SETTING_REASON_LENGTH,
  SCHEDULABLE_SETTING_KEYS,
  type SchedulableSettingKey,
  type ScheduleSettingRequest,
  SETTING_KEYS,
  SETTLEMENT_ENTRIES_MAX_PAGE,
  type SettingKey,
  PAYMENT_COLLECTIONS,
  PAYOUT_DIRECTIONS,
  PAYOUT_METHODS,
  PAYMENT_METHODS,
  type CreatePayoutRequest,
  type DriverPayoutAccount,
  type Currency,
  type MarkPayoutSentRequest,
  type PaymentMethod,
  type RejectDebtReportRequest,
  type ReportDebtPaymentRequest,
  type MarkRefundedRequest,
  type PaymentCollection,
  type PayoutDirection,
  type PayoutMethod,
  type RefundTier,
  type RideCancellationPolicy,
  type SetIndependentCommissionRequest,
  type SetOrganizationPolicyRequest,
  type UpdateSettlementPolicyRequest,
  type SettlementEntriesQuery,
  type VoidPayoutRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import { HistoryPageQuery } from '../../common/pagination.dto.js';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Allow,
  IsArray,
  IsDateString,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

export class SettlementEntriesQueryDto implements SettlementEntriesQuery {
  @ApiPropertyOptional({ example: '2026-10', description: 'Venezuelan calendar month' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must look like 2026-10' })
  month?: string;

  @ApiPropertyOptional({ example: 50, description: 'Page size, 1 to 100 (100 by default)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SETTLEMENT_ENTRIES_MAX_PAGE)
  limit?: number;

  @ApiPropertyOptional({ example: 0, description: 'Entries to skip, newest first' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  offset?: number;
}

export class RefundTierDto implements RefundTier {
  @ApiProperty({ example: 48, description: 'Hours before boarding, in quarters (0.5 = 30 min)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(720)
  hoursBefore!: number;

  @ApiProperty({ example: 100, description: 'Percent of the fare refunded' })
  @IsInt()
  @Min(0)
  @Max(100)
  percent!: number;
}

const commissionMessage = {
  message: 'commissionRate must be a percentage between 0 and 100 with up to 2 decimals',
};

export class RideCancellationPolicyDto implements RideCancellationPolicy {
  @ApiProperty({
    example: 3,
    description: 'Free cancelling for these minutes after a line took it',
  })
  @IsInt()
  @Min(0)
  @Max(60)
  freeMinutes!: number;

  @ApiProperty({ example: 50, description: "Late cancelling: this % of the line's fare" })
  @IsInt()
  @Min(0)
  @Max(100)
  feePercent!: number;
}

export class SettlementPolicyDto implements UpdateSettlementPolicyRequest {
  @ApiPropertyOptional({
    maxLength: MAX_SETTING_REASON_LENGTH,
    description: 'Shown in the history',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SETTING_REASON_LENGTH)
  reason?: string;

  @ApiProperty({ example: '8.00' })
  @IsString()
  @Matches(COMMISSION_PATTERN, commissionMessage)
  commissionRate!: string;

  @ApiProperty({ type: [RefundTierDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_REFUND_TIERS)
  @ValidateNested({ each: true })
  @Type(() => RefundTierDto)
  refundTiers!: RefundTierDto[];

  @ApiProperty({
    type: [RefundTierDto],
    required: false,
    description: 'Suburban routes; omitted: unchanged',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_REFUND_TIERS)
  @ValidateNested({ each: true })
  @Type(() => RefundTierDto)
  suburbanRefundTiers?: RefundTierDto[];

  @ApiPropertyOptional({ type: RideCancellationPolicyDto, description: 'Omitted: unchanged' })
  @IsOptional()
  @ValidateNested()
  @Type(() => RideCancellationPolicyDto)
  rideCancellation?: RideCancellationPolicyDto;
}

export class SetOrganizationPolicyDto implements SetOrganizationPolicyRequest {
  @ApiPropertyOptional({
    maxLength: MAX_SETTING_REASON_LENGTH,
    description: 'Shown in the history',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SETTING_REASON_LENGTH)
  reason?: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '7.50',
    description: 'null: platform default',
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(COMMISSION_PATTERN, commissionMessage)
  commissionRate!: string | null;

  @ApiProperty({ type: [RefundTierDto], nullable: true, description: 'null: platform default' })
  @ValidateIf((_, value) => value !== null)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_REFUND_TIERS)
  @ValidateNested({ each: true })
  @Type(() => RefundTierDto)
  refundTiers!: RefundTierDto[] | null;

  @ApiPropertyOptional({ enum: PAYMENT_COLLECTIONS, description: 'Omitted: unchanged' })
  @IsOptional()
  @IsIn(PAYMENT_COLLECTIONS)
  paymentCollection?: PaymentCollection;

  @ApiProperty({
    required: false,
    description: 'Its departures accept trip packs; omitted: unchanged',
  })
  @IsOptional()
  @IsBoolean()
  acceptsTripPacks?: boolean;
}

export class CreatePayoutDto implements CreatePayoutRequest {
  @ApiPropertyOptional({ enum: PAYOUT_DIRECTIONS, default: 'to_operator' })
  @IsOptional()
  @IsIn(PAYOUT_DIRECTIONS)
  direction?: PayoutDirection;

  @ApiPropertyOptional({ description: 'Pay this driver of the organization (ADR-030)' })
  @IsOptional()
  @IsUUID()
  driverUserId?: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ example: '350.00' })
  @Matches(AMOUNT, { message: 'amount must be a decimal with up to 2 places' })
  amount!: string;

  @ApiProperty({ enum: PAYOUT_METHODS })
  @IsIn(PAYOUT_METHODS)
  method!: PayoutMethod;

  @ApiProperty({ example: '00123456789', description: 'Bank or wallet reference' })
  @IsString()
  @Length(2, 120)
  reference!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class VoidPayoutDto implements VoidPayoutRequest {
  @ApiProperty({ example: 'Monto equivocado' })
  @IsString()
  @Length(3, 500)
  reason!: string;
}

export class SetPayoutApprovalDto {
  @ApiProperty({ example: '100.00', description: 'USD payouts of at least this need approval' })
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  thresholdUsd!: string;

  @ApiProperty({ example: '4000.00', description: 'VES payouts of at least this need approval' })
  @IsString()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  thresholdVes!: string;

  @ApiProperty({ example: 1, description: 'People besides the one who recorded it (1 to 3)' })
  @IsInt()
  @Min(1)
  @Max(3)
  approvalsRequired!: number;
}

export class SetEmptySeatsDto {
  @ApiProperty({ example: 100, description: 'Price of an empty seat, % of the fare (50 to 100)' })
  @IsInt()
  @Min(50)
  @Max(100)
  percent!: number;
}

export class MarkRefundedDto implements MarkRefundedRequest {
  @ApiProperty({ example: '00987654321', description: 'Reference of the refund transfer' })
  @IsString()
  @Length(2, 120)
  reference!: string;
}

export class DriverPayoutAccountDto implements DriverPayoutAccount {
  @ApiProperty({ enum: PAYOUT_METHODS })
  @IsIn(PAYOUT_METHODS)
  method!: PayoutMethod;

  @ApiProperty({ example: '0102 – Banco de Venezuela' })
  @IsString()
  @Length(2, 80)
  bank!: string;

  @ApiProperty({ example: '0414-1234567', description: 'Phone, account number or wallet' })
  @IsString()
  @Length(4, 120)
  account!: string;

  @ApiProperty({ example: 'V-12345678' })
  @IsString()
  @Length(4, 20)
  holderId!: string;

  @ApiProperty({ example: 'Carlos Pérez' })
  @IsString()
  @Length(2, 120)
  holderName!: string;
}

export class SetIndependentCommissionDto implements SetIndependentCommissionRequest {
  @ApiProperty({ example: '10.00', description: 'Percentage; a raise starts 30 days later' })
  @IsString()
  @Matches(COMMISSION_PATTERN, { message: 'rate must be a percentage from 0 to 100' })
  rate!: string;

  @ApiPropertyOptional({
    maxLength: MAX_SETTING_REASON_LENGTH,
    description: 'Shown in the history',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SETTING_REASON_LENGTH)
  reason?: string;
}

export class MarkPayoutSentDto implements MarkPayoutSentRequest {
  @ApiProperty({ example: '00012345' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  reference!: string;
}

export class ReportDebtPaymentDto implements ReportDebtPaymentRequest {
  @IsUUID()
  organizationId!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ example: '25.00' })
  @Matches(AMOUNT, { message: 'amount must look like 25.00' })
  amount!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method!: PaymentMethod;

  @ApiProperty({ example: '00123456', description: 'Operation number of the transfer' })
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  reference!: string;
}

export class RejectDebtReportDto implements RejectDebtReportRequest {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class SettingsHistoryQueryDto extends HistoryPageQuery {
  @ApiPropertyOptional({ description: "Only this operator's changes" })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({ enum: ['platform'], description: 'Only the platform defaults' })
  @IsOptional()
  @IsIn(['platform'])
  scope?: 'platform';

  @ApiPropertyOptional({ enum: SETTING_KEYS })
  @IsOptional()
  @IsIn(SETTING_KEYS)
  key?: SettingKey;
}

export class ScheduleSettingDto implements ScheduleSettingRequest {
  @ApiPropertyOptional({ description: 'Omitted: the platform defaults' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ enum: SCHEDULABLE_SETTING_KEYS })
  @IsIn(SCHEDULABLE_SETTING_KEYS)
  key!: SchedulableSettingKey;

  @ApiProperty({
    nullable: true,
    description:
      'A rate ("9.00") or a list of refund tiers; null: the operator goes back to the platform value',
  })
  @Allow()
  value!: ScheduleSettingRequest['value'];

  @ApiProperty({ example: '2027-01-01T00:00:00-04:00' })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional({ maxLength: MAX_SETTING_REASON_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SETTING_REASON_LENGTH)
  reason?: string;
}
