import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DRIVER_DEPARTURE_MAX_SEATS,
  type AssignTripRequest,
  type ConfirmDepartureRequest,
  type CancelDepartureRequest,
  type ClaimDepartureRequest,
  type DriverPositionRequest,
  type DriverSharingRequest,
  type MarkTripRequest,
  type MovePassengersRequest,
  type PublishDepartureRequest,
  type PublishProvisionalDepartureRequest,
  type SetDepartureDelayRequest,
  type SetServiceNoticeRequest,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsLatitude,
  IsLongitude,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class DispatchDateQueryDto {
  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'date must be YYYY-MM-DD' })
  date!: string;
}

export class ConfirmDepartureDto implements ConfirmDepartureRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-12-22' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;
}

export class AssignTripDto implements AssignTripRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20', description: 'Date the vehicle leaves the route origin' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty({ type: String, nullable: true, description: 'null clears the vehicle' })
  @ValidateIf((o: AssignTripDto) => o.vehicleId !== null)
  @IsUUID()
  vehicleId!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'null clears the driver' })
  @ValidateIf((o: AssignTripDto) => o.driverUserId !== null)
  @IsUUID()
  driverUserId!: string | null;
}

export class CancelDepartureDto implements CancelDepartureRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty({
    example: 'La unidad tuvo una falla mecánica.',
    description: 'Shown to passengers',
  })
  @IsString()
  @Length(5, 300)
  reason!: string;
}

export class MarkTripDto implements MarkTripRequest {
  @ApiProperty({ required: false, description: 'When the driver tapped it, if sent later' })
  @IsOptional()
  @IsDateString()
  at?: string;
}

export class MovePassengersDto implements MovePassengersRequest {
  @ApiProperty({ description: 'The departure the passengers leave' })
  @IsUUID()
  fromTripId!: string;

  @ApiProperty({ description: 'The departure they move to (same route and day)' })
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty({ required: false, type: [String], description: 'Only these bookings' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  bookingIds?: string[];
}

export class PublishDepartureDto implements PublishDepartureRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;

  @ApiProperty({ example: '05:30', description: 'Today, at the route origin' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'departureTime must be HH:MM' })
  departureTime!: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(DRIVER_DEPARTURE_MAX_SEATS)
  seats!: number;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'A later day (ADR-323); default today',
  })
  @IsOptional()
  @IsCalendarDate({ message: 'serviceDate must look like 2026-12-31' })
  serviceDate?: string;
}

export class SetDepartureDelayDto implements SetDepartureDelayRequest {
  @ApiProperty()
  @IsUUID()
  tripId!: string;

  @ApiProperty({ example: 30, description: '0 puts it back on time; otherwise 5 to 240' })
  @IsInt()
  @Min(0)
  @Max(240)
  minutes!: number;

  @ApiPropertyOptional({ nullable: true, example: 'Esperando combustible' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string | null;
}

export class SetServiceNoticeDto implements SetServiceNoticeRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Sin gasolina hoy',
    description: 'Why the route is not running; null lifts the notice',
  })
  @ValidateIf((o: SetServiceNoticeDto) => o.reason !== null)
  @IsString()
  @MaxLength(200)
  reason!: string | null;
}

export class DriverPositionDto implements DriverPositionRequest {
  @ApiProperty({ example: 8.3725, minimum: -90, maximum: 90 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -62.642, minimum: -180, maximum: 180 })
  @IsLongitude()
  longitude!: number;
}

export class DriverSharingDto implements DriverSharingRequest {
  @ApiProperty({ description: 'true: share the position now; false: pause' })
  @IsBoolean()
  on!: boolean;
}

export class ClaimDepartureDto implements ClaimDepartureRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-12-24' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;
}

export class PublishProvisionalDepartureDto implements PublishProvisionalDepartureRequest {
  @ApiProperty()
  @IsUUID()
  proposalId!: string;

  @ApiProperty()
  @IsUUID()
  originStopId!: string;

  @ApiProperty({ example: '2026-12-28' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @ApiProperty({ example: '05:30' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'departureTime must be HH:MM' })
  departureTime!: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(DRIVER_DEPARTURE_MAX_SEATS)
  seats!: number;

  @ApiProperty({ example: '8.00', description: 'USD per seat' })
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'price must be an amount with up to 2 decimals' })
  price!: string;
}
