import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  MAX_VEHICLE_ADVANCE_TEXT_LENGTH,
  type CreateVehicleAdvanceRequest,
  type Currency,
} from '@vtp/shared-types';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class CreateVehicleAdvanceDto implements CreateVehicleAdvanceRequest {
  @ApiProperty({ example: '10.00' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'amount must look like 12.50' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ example: '2026-12-28' })
  @IsCalendarDate({ message: 'Dates must look like 2026-10-31' })
  givenOn!: string;

  @ApiPropertyOptional({ description: 'Who received it' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_VEHICLE_ADVANCE_TEXT_LENGTH)
  driverName?: string;

  @ApiPropertyOptional({ description: 'A driver who drove for the company lately' })
  @IsOptional()
  @IsUUID()
  driverUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_VEHICLE_ADVANCE_TEXT_LENGTH)
  note?: string;
}
