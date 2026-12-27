import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DRIVER_LEVEL_BENEFITS_MAX,
  MAX_ADVANCE_WEEKLY_PERCENT,
  MAX_PAYMENT_GRACE_DAYS,
  DRIVER_LEVEL_NAME_MAX,
  MAX_DRIVER_LEVELS,
  type ReplaceDriverLevelsRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumberString,
  Matches,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

class DriverLevelDto {
  @ApiPropertyOptional({
    description: 'Existing level to keep (and its history); omit for a new one',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ maxLength: DRIVER_LEVEL_NAME_MAX })
  @IsString()
  @Length(1, DRIVER_LEVEL_NAME_MAX)
  name!: string;

  @ApiProperty({ minimum: 0, maximum: 100000 })
  @IsInt()
  @Min(0)
  @Max(100_000)
  minTrips!: number;

  @ApiProperty({ minimum: 0, maximum: 240 })
  @IsInt()
  @Min(0)
  @Max(240)
  minMonths!: number;

  @ApiProperty({ nullable: true, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(5)
  minRating!: number | null;

  @ApiProperty({ minimum: 0, maximum: 1000 })
  @IsInt()
  @Min(0)
  @Max(1000)
  minRatedTrips!: number;

  @ApiPropertyOptional({ nullable: true, maxLength: DRIVER_LEVEL_BENEFITS_MAX })
  @IsOptional()
  @IsString()
  @Length(0, DRIVER_LEVEL_BENEFITS_MAX)
  benefits!: string | null;

  @ApiProperty({ description: 'Points off the commission, e.g. "2.00"', example: '0.00' })
  @IsNumberString({ no_symbols: false })
  @Matches(/^\d{1,2}(\.\d{1,2})?$/)
  commissionDiscount!: string;

  @ApiPropertyOptional({ description: 'Only used while financing is switched on' })
  @IsOptional()
  @IsBoolean()
  financing?: boolean;

  @ApiPropertyOptional({ description: 'Advance limit in dollars; only while financing is on' })
  @IsOptional()
  @Matches(/^\d{1,5}(\.\d{1,2})?$/)
  advanceLimit?: string;
}

class DriverLevelSettingsDto {
  @ApiProperty()
  @IsBoolean()
  punctualPayments!: boolean;

  @ApiProperty({ minimum: 0, maximum: MAX_PAYMENT_GRACE_DAYS })
  @IsInt()
  @Min(0)
  @Max(MAX_PAYMENT_GRACE_DAYS)
  paymentGraceDays!: number;

  @ApiProperty()
  @IsBoolean()
  documentsUpToDate!: boolean;

  @ApiProperty({ minimum: 1, maximum: MAX_ADVANCE_WEEKLY_PERCENT })
  @IsInt()
  @Min(1)
  @Max(MAX_ADVANCE_WEEKLY_PERCENT)
  advanceWeeklyPercent!: number;

  @ApiProperty()
  @IsBoolean()
  financingEnabled!: boolean;
}

export class ReplaceDriverLevelsDto implements ReplaceDriverLevelsRequest {
  @ApiProperty({ type: DriverLevelSettingsDto })
  @ValidateNested()
  @Type(() => DriverLevelSettingsDto)
  settings!: DriverLevelSettingsDto;

  @ApiProperty({ type: [DriverLevelDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_DRIVER_LEVELS)
  @ValidateNested({ each: true })
  @Type(() => DriverLevelDto)
  levels!: DriverLevelDto[];
}
