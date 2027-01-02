import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CURRENCIES,
  EXPENSE_KINDS,
  MAINTENANCE_KINDS,
  MAX_EXPENSE_NOTE_LENGTH,
  MAX_ODOMETER_KM,
  MAX_OWN_RIDE_PASSENGERS,
  OWN_RIDE_METHODS,
  OWN_RIDE_MODES,
  type CreateExpenseRequest,
  type CreateMaintenanceRequest,
  type CreateOwnRideRequest,
  type Currency,
  type ExpenseKind,
  type SetExpenseSharingRequest,
  type MaintenanceDoneRequest,
  type MaintenanceKind,
  type OwnRideMethod,
  type OwnRideMode,
  type SetOdometerRequest,
  type UpdateMaintenanceRequest,
} from '@vtp/shared-types';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;
const dateMessage = { message: 'Dates must look like 2026-10-31' };

export class CreateExpenseDto implements CreateExpenseRequest {
  @ApiProperty({ enum: EXPENSE_KINDS })
  @IsIn(EXPENSE_KINDS)
  kind!: ExpenseKind;

  @ApiProperty({ example: '12.50' })
  @Matches(AMOUNT, { message: 'amount must look like 12.50' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsCalendarDate(dateMessage)
  spentOn?: string;

  @ApiPropertyOptional({ maxLength: MAX_EXPENSE_NOTE_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_EXPENSE_NOTE_LENGTH)
  note?: string;

  @ApiPropertyOptional({ description: 'One of GET /me/expenses/trips' })
  @IsOptional()
  @IsUUID()
  tripId?: string;

  @ApiPropertyOptional({ description: 'Needs tripId; the trip’s organization sees the cost' })
  @IsOptional()
  @IsBoolean()
  shareWithOrganization?: boolean;
}

export class SetExpenseSharingDto implements SetExpenseSharingRequest {
  @ApiProperty()
  @IsBoolean()
  shared!: boolean;
}

export class ProfitQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsCalendarDate(dateMessage)
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsCalendarDate(dateMessage)
  to?: string;
}

export class CreateMaintenanceDto implements CreateMaintenanceRequest {
  @ApiProperty({ enum: MAINTENANCE_KINDS })
  @IsIn(MAINTENANCE_KINDS)
  kind!: MaintenanceKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 3650 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  everyDays?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ODOMETER_KM })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ODOMETER_KM)
  everyKm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate(dateMessage)
  lastDoneOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER_KM)
  lastDoneKm?: number;
}

export class UpdateMaintenanceDto implements UpdateMaintenanceRequest {
  @ApiPropertyOptional({ minimum: 1, maximum: 3650, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(3650)
  everyDays?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ODOMETER_KM, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_ODOMETER_KM)
  everyKm?: number | null;
}

export class MaintenanceDoneDto implements MaintenanceDoneRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate(dateMessage)
  doneOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER_KM)
  km?: number;
}

export class SetOdometerDto implements SetOdometerRequest {
  @ApiProperty({ minimum: 0, maximum: MAX_ODOMETER_KM })
  @IsInt()
  @Min(0)
  @Max(MAX_ODOMETER_KM)
  km!: number;
}

export class CreateOwnRideDto implements CreateOwnRideRequest {
  @ApiProperty({ description: 'Chosen by the phone: sent twice it is still one ride' })
  @IsUUID()
  clientId!: string;

  @ApiProperty({ enum: OWN_RIDE_MODES })
  @IsIn(OWN_RIDE_MODES)
  mode!: OwnRideMode;

  @ApiProperty({ example: '12.50' })
  @Matches(AMOUNT, { message: 'amount must look like 12.50' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_OWN_RIDE_PASSENGERS })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_OWN_RIDE_PASSENGERS)
  passengers?: number;

  @ApiProperty({ enum: OWN_RIDE_METHODS })
  @IsIn(OWN_RIDE_METHODS)
  paymentMethod!: OwnRideMethod;

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsCalendarDate(dateMessage)
  occurredOn?: string;

  @ApiPropertyOptional({ maxLength: MAX_EXPENSE_NOTE_LENGTH })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_EXPENSE_NOTE_LENGTH)
  note?: string;
}
