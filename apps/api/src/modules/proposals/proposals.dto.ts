import { ApiProperty } from '@nestjs/swagger';
import {
  PROPOSAL_LIMITS,
  PROPOSAL_SETTLEMENT_FREQUENCIES,
  parsePercent,
  type ProposalInput,
  type ProposalSettlementFrequency,
} from '@vtp/shared-types';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Blank, or a percentage between 0 and 100. */
@ValidatorConstraint({ name: 'blankOrPercent', async: false })
class BlankOrPercent implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && (value === '' || parsePercent(value) !== null);
  }
  defaultMessage(): string {
    return 'must be blank or a percentage between 0 and 100';
  }
}

const TEXT = PROPOSAL_LIMITS.textLength;

export class ProposalDto implements ProposalInput {
  @ApiProperty() @trim() @IsString() @MinLength(1) @MaxLength(TEXT) title!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) vtpName!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) vtpRif!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) vtpAddress!: string;
  @ApiProperty() @trim() @IsString() @MinLength(1) @MaxLength(TEXT) companyName!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) companyRif!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) companyAddress!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) representativeName!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) representativeId!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(PROPOSAL_LIMITS.routesLength) routes!: string;

  @ApiProperty({ type: String, nullable: true, example: '2027-01-15' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate!: string | null;

  @ApiProperty()
  @IsInt()
  @Min(PROPOSAL_LIMITS.minDurationDays)
  @Max(PROPOSAL_LIMITS.maxDurationDays)
  durationDays!: number;

  @ApiProperty() @trim() @Validate(BlankOrPercent) pilotCommissionPercent!: string;
  @ApiProperty() @trim() @Validate(BlankOrPercent) afterCommissionPercent!: string;

  @ApiProperty({ enum: PROPOSAL_SETTLEMENT_FREQUENCIES })
  @IsIn(PROPOSAL_SETTLEMENT_FREQUENCIES)
  settlementFrequency!: ProposalSettlementFrequency;

  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) supportChannel!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) supportHours!: string;

  @ApiProperty()
  @IsInt()
  @Min(PROPOSAL_LIMITS.minNoticeDays)
  @Max(PROPOSAL_LIMITS.maxNoticeDays)
  noticeDays!: number;

  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) refundPolicy!: string;
  @ApiProperty() @IsBoolean() mayNameCompany!: boolean;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) jurisdiction!: string;
  @ApiProperty() @trim() @IsString() @MaxLength(TEXT) city!: string;
}
