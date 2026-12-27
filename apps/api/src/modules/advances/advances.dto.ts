import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ADVANCE_NOTE_MAX,
  PAYOUT_METHODS,
  type MarkAdvanceSentRequest,
  type PayoutMethod,
  type RejectAdvanceRequest,
  type ReportAdvancePaymentRequest,
  type RequestAdvanceRequest,
} from '@vtp/shared-types';
import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';

const MONEY = /^\d{1,7}(\.\d{1,2})?$/;

export class RequestAdvanceDto implements RequestAdvanceRequest {
  @ApiProperty({ example: '50.00' })
  @Matches(MONEY)
  amount!: string;

  @ApiPropertyOptional({ maxLength: ADVANCE_NOTE_MAX })
  @IsOptional()
  @IsString()
  @Length(0, ADVANCE_NOTE_MAX)
  note?: string;
}

export class ReportAdvancePaymentDto implements ReportAdvancePaymentRequest {
  @ApiProperty({ example: '20.00' })
  @Matches(MONEY)
  amount!: string;

  @ApiProperty({ enum: PAYOUT_METHODS })
  @IsIn([...PAYOUT_METHODS])
  method!: PayoutMethod;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @Length(1, 100)
  reference!: string;
}

export class MarkAdvanceSentDto implements MarkAdvanceSentRequest {
  @ApiProperty({ enum: PAYOUT_METHODS })
  @IsIn([...PAYOUT_METHODS])
  method!: PayoutMethod;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @Length(1, 100)
  reference!: string;
}

export class RejectAdvanceDto implements RejectAdvanceRequest {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @Length(1, 200)
  reason!: string;
}
