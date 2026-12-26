import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  EXPENSE_KINDS,
  MAX_COVER_NOTE_LENGTH,
  MAX_EXPENSE_NOTE_LENGTH,
  type CreateVehicleExpenseRequest,
  type LinkVehicleExpenseRequest,
  type Currency,
  type ExpenseKind,
} from '@vtp/shared-types';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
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

  @ApiPropertyOptional({ description: 'The cost a driver shared that this one repeats (ADR-293)' })
  @IsOptional()
  @IsUUID()
  coversDriverExpenseId?: string | null;

  @ApiPropertyOptional({ maxLength: MAX_COVER_NOTE_LENGTH, description: 'Why the amount differs' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_COVER_NOTE_LENGTH)
  coverNote?: string;

  @ApiPropertyOptional({ description: 'It repeats no driver cost: do not suggest or link it' })
  @IsOptional()
  @IsBoolean()
  notDuplicate?: boolean;
}

export class LinkVehicleExpenseDto implements LinkVehicleExpenseRequest {
  @ApiProperty({ nullable: true, type: String, description: 'null removes the link' })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  driverExpenseId!: string | null;

  @ApiPropertyOptional({ maxLength: MAX_COVER_NOTE_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_COVER_NOTE_LENGTH)
  coverNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notDuplicate?: boolean;
}
