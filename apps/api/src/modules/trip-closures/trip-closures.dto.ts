import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  type CashAmount,
  type CloseTripRequest,
  type Currency,
  type ReviewTripClosureRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class CashAmountDto implements CashAmount {
  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ example: '35.50' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'amount must be a positive amount' })
  amount!: string;
}

export class CloseTripDto implements CloseTripRequest {
  @ApiProperty({ type: [CashAmountDto] })
  @IsArray()
  @ArrayMaxSize(CURRENCIES.length)
  @ValidateNested({ each: true })
  @Type(() => CashAmountDto)
  declaredCash!: CashAmountDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 500)
  notes?: string;
}

export class ReviewTripClosureDto implements ReviewTripClosureRequest {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @Length(3, 500)
  notes!: string;
}

export class TripClosuresQueryDto {
  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @IsCalendarDate()
  date?: string;
}
