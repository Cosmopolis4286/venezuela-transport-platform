import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  LOW_FARE_LIMITS,
  type LowFareSettings,
  type AssistedTaxiRequest,
  type DriverAvailabilityRequest,
  type DriverLocationRequest,
  type CreateAnnouncementRequest,
  type RateTaxiRideRequest,
  type LiftDriverSuspensionRequest,
  type ResolveSafetyIncidentRequest,
  CURRENCIES,
  MAX_TAXI_PASSENGERS,
  ON_DEMAND_MODES,
  TAXI_DIRECTIONS,
  TAXI_RIDE_KINDS,
  type OnDemandMode,
  type ReplaceOnDemandFaresRequest,
  type TaxiRideKind,
  type AcceptTaxiRideRequest,
  type AssignTaxiRideRequest,
  type CompleteTaxiRideRequest,
  type PickUpTaxiRideRequest,
  type Currency,
  type ReplaceTaxiTerminalsRequest,
  type RequestTaxiRequest,
  type TaxiDirection,
  type AvailabilityMapSetting,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DiffersFrom } from '../../common/validators/differs-from.js';
import { Type } from 'class-transformer';

const AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;

export class PassengerLocationDto {
  @ApiProperty({ example: 8.3725, minimum: -90, maximum: 90 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -62.642, minimum: -180, maximum: 180 })
  @IsLongitude()
  longitude!: number;
}

export class RequestTaxiDto implements RequestTaxiRequest {
  @ApiPropertyOptional({ enum: TAXI_RIDE_KINDS, default: 'terminal' })
  @IsOptional()
  @IsIn(TAXI_RIDE_KINDS)
  kind?: TaxiRideKind;

  @ApiPropertyOptional({ description: 'Terminal rides' })
  @IsOptional()
  @IsUUID()
  terminalStopId?: string;

  @ApiPropertyOptional({ enum: TAXI_DIRECTIONS, description: 'Terminal rides' })
  @IsOptional()
  @IsIn(TAXI_DIRECTIONS)
  direction?: TaxiDirection;

  @ApiPropertyOptional({ description: 'Stretch rides' })
  @IsOptional()
  @IsUUID()
  fromStopId?: string;

  @ApiPropertyOptional({ description: 'Stretch rides' })
  @IsOptional()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId?: string;

  @ApiPropertyOptional({ enum: ON_DEMAND_MODES, description: 'Stretch rides' })
  @IsOptional()
  @IsIn(ON_DEMAND_MODES)
  mode?: OnDemandMode;

  @ApiPropertyOptional({ description: 'Stretch rides booked for a time (ISO); omitted: now' })
  @IsOptional()
  @IsISO8601()
  scheduledFor?: string;

  @ApiPropertyOptional({
    example: 'Av. Bolívar, edificio Sol, frente a la plaza',
    description: 'Required for terminal rides; stretch rides default to the origin stop',
  })
  @IsOptional()
  @IsString()
  @Length(5, 200)
  address?: string;

  @ApiPropertyOptional({ example: 'Llevo dos maletas' })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  notes?: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_TAXI_PASSENGERS)
  passengers!: number;

  @ApiPropertyOptional({ description: 'Stretch rides: pay with this trip pack of yours' })
  @IsOptional()
  @IsUUID()
  tripPackId?: string;

  @ApiPropertyOptional({ example: '0414-1234567' })
  @IsOptional()
  @IsString()
  @Length(0, 20)
  contactPhone?: string;

  @ApiPropertyOptional({ type: PassengerLocationDto, description: 'Where the passenger is' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PassengerLocationDto)
  location?: PassengerLocationDto;
}

class FareDto {
  @ApiProperty()
  @IsUUID()
  vehicleId!: string;

  @ApiPropertyOptional({ example: '8.00', description: 'Terminal rides only' })
  @IsOptional()
  @IsString()
  @Matches(AMOUNT, { message: 'fareAmount must be a positive decimal with up to 2 decimals' })
  fareAmount?: string;

  @ApiPropertyOptional({ enum: CURRENCIES, description: 'Terminal rides only' })
  @IsOptional()
  @IsIn(CURRENCIES)
  fareCurrency?: Currency;
}

export class AcceptTaxiRideDto extends FareDto implements AcceptTaxiRideRequest {
  @ApiProperty()
  @IsUUID()
  organizationId!: string;
}

export class AssignTaxiRideDto extends FareDto implements AssignTaxiRideRequest {
  @ApiProperty()
  @IsUUID()
  driverUserId!: string;
}

export class ReplaceTaxiTerminalsDto implements ReplaceTaxiTerminalsRequest {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  stopIds!: string[];
}

class OnDemandFareDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @IsUUID('all', { each: true })
  stopIds!: [string, string];

  @ApiProperty({ enum: ON_DEMAND_MODES })
  @IsIn(ON_DEMAND_MODES)
  mode!: OnDemandMode;

  @ApiProperty({ example: '4.00' })
  @Matches(AMOUNT, { message: 'amount must be a positive decimal with up to 2 decimals' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;
}

export class ReplaceOnDemandFaresDto implements ReplaceOnDemandFaresRequest {
  @ApiProperty({ type: [OnDemandFareDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OnDemandFareDto)
  fares!: OnDemandFareDto[];

  @ApiPropertyOptional({
    description: 'Version of the fares being edited; a 409 FARES_CHANGED if they changed since.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  expectedVersion?: string;

  @ApiPropertyOptional({
    description:
      'Confirms fares more than 50 % away from the official one; otherwise a 409 FARE_FAR_FROM_OFFICIAL.',
  })
  @IsOptional()
  @IsBoolean()
  confirmFarFromOfficial?: boolean;
}

export class StretchOptionsQueryDto {
  @ApiProperty()
  @IsUUID()
  from!: string;

  @ApiProperty()
  @IsUUID()
  to!: string;
}

export class CompleteTaxiRideDto implements CompleteTaxiRideRequest {
  @ApiPropertyOptional({
    description: 'false: the passenger did not pay the pending cancellation fees (default true)',
  })
  @IsOptional()
  @IsBoolean()
  feesCollected?: boolean;
}

export class PickUpTaxiRideDto implements PickUpTaxiRideRequest {
  @ApiPropertyOptional({ example: '0427', description: 'Required for rides paid with a pack' })
  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'pickupCode must be 4 digits' })
  pickupCode?: string;
}

/** Staff ask for a taxi or motorcycle for someone on WhatsApp (ADR-037); packs are app-only. */
export class AssistedTaxiDto
  extends OmitType(RequestTaxiDto, ['contactPhone', 'tripPackId'] as const)
  implements AssistedTaxiRequest
{
  @ApiProperty({ example: 'Carmen' })
  @IsString()
  @Length(2, 80)
  customerName!: string;

  @ApiProperty({ example: '0416-5551234' })
  @IsString()
  @Length(7, 20)
  customerPhone!: string;
}

export class RateTaxiRideDto implements RateTaxiRideRequest {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ example: 'Muy amable y puntual' })
  @IsOptional()
  @IsString()
  @Length(0, 300)
  comment?: string;
}

export class DriverAvailabilityDto implements DriverAvailabilityRequest {
  @ApiProperty({ description: 'true: online, taking requests; false: offline' })
  @IsBoolean()
  online!: boolean;
}

export class DriverLocationDto implements DriverLocationRequest {
  @ApiProperty({ example: 8.3725, minimum: -90, maximum: 90 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -62.642, minimum: -180, maximum: 180 })
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional({ example: 12, description: 'Meters, as the phone reports it' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000)
  accuracyMeters?: number;
}

export class ResolveSafetyIncidentDto implements ResolveSafetyIncidentRequest {
  @ApiProperty({ description: 'What was done; kept with the alert' })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  notes!: string;
}

export class LiftDriverSuspensionDto implements LiftDriverSuspensionRequest {
  @ApiProperty({ description: 'What was reviewed or agreed with the driver; they see it' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  notes!: string;
}

export class AvailabilityMapDto implements AvailabilityMapSetting {
  @ApiProperty({ description: 'Show how many drivers are available near the terminals (ADR-063)' })
  @IsBoolean()
  on!: boolean;
}

export class LowFareSettingsDto implements LowFareSettings {
  @ApiProperty({
    minimum: LOW_FARE_LIMITS.ratioPercent.min,
    maximum: LOW_FARE_LIMITS.ratioPercent.max,
  })
  @IsInt()
  @Min(LOW_FARE_LIMITS.ratioPercent.min)
  @Max(LOW_FARE_LIMITS.ratioPercent.max)
  ratioPercent!: number;

  @ApiProperty({ minimum: LOW_FARE_LIMITS.minRides.min, maximum: LOW_FARE_LIMITS.minRides.max })
  @IsInt()
  @Min(LOW_FARE_LIMITS.minRides.min)
  @Max(LOW_FARE_LIMITS.minRides.max)
  minRides!: number;

  @ApiProperty({ minimum: LOW_FARE_LIMITS.windowDays.min, maximum: LOW_FARE_LIMITS.windowDays.max })
  @IsInt()
  @Min(LOW_FARE_LIMITS.windowDays.min)
  @Max(LOW_FARE_LIMITS.windowDays.max)
  windowDays!: number;
}

export class CreateAnnouncementDto implements CreateAnnouncementRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  fromStopId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  toStopId!: string;

  @ApiProperty({ enum: ON_DEMAND_MODES })
  @IsIn(ON_DEMAND_MODES)
  mode!: OnDemandMode;

  @ApiProperty({ example: '2026-12-27T14:00:00-04:00', description: 'When the driver sets off' })
  @IsISO8601()
  departsAt!: string;
}
