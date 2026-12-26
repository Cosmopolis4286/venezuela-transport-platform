import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  EXPENSE_KINDS,
  MAX_EXPENSE_NOTE_LENGTH,
  type CreateVehicleExpenseRequest,
  type Currency,
  type ExpenseKind,
} from '@vtp/shared-types';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class CreateVehicleExpenseDto implements CreateVehicleExpenseRequest {
  @ApiProperty({ enum: EXPENSE_KINDS })
  @IsIn(EXPENSE_KINDS)
  kind!: ExpenseKind;

  @ApiProperty({ example: '35.00' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'amount must look like 12.50' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ example: '2026-12-07' })
  @IsCalendarDate({ message: 'Dates must look like 2026-10-31' })
  spentOn!: string;

  @ApiPropertyOptional({ maxLength: MAX_EXPENSE_NOTE_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_EXPENSE_NOTE_LENGTH)
  note?: string;
}
