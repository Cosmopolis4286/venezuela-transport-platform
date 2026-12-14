import { ApiProperty } from '@nestjs/swagger';
import {
  MAX_CASH_PASSENGERS,
  type CreateCashSaleRequest,
  type VoidCashSaleRequest,
} from '@vtp/shared-types';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { DiffersFrom } from '../../common/validators/differs-from.js';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class CreateCashSaleDto implements CreateCashSaleRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;

  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1)
  @Max(MAX_CASH_PASSENGERS)
  passengers!: number;

  @ApiProperty({ required: false, description: 'Chosen by the phone; a resend is kept once' })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiProperty({ required: false, description: 'When sold, if sent later (no signal)' })
  @IsOptional()
  @IsDateString()
  soldAt?: string;
}

export class VoidCashSaleDto implements VoidCashSaleRequest {
  @ApiProperty({ example: 'Lo registré dos veces' })
  @IsString()
  @Length(3, 200)
  reason!: string;
}

export class CashSalesDayQueryDto {
  @ApiProperty({ required: false, example: '2026-11-12', description: 'Default: today' })
  @IsOptional()
  @IsCalendarDate({ message: 'date must look like 2026-11-12' })
  date?: string;
}
