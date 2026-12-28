import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MAX_VEHICLE_ADVANCE_TEXT_LENGTH,
  type CreateBalanceSettlementRequest,
} from '@vtp/shared-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class CreateBalanceSettlementDto implements CreateBalanceSettlementRequest {
  @ApiProperty({ example: '2026-12-28' })
  @IsCalendarDate({ message: 'Dates must look like 2026-10-31' })
  throughDay!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_VEHICLE_ADVANCE_TEXT_LENGTH)
  note?: string;
}
