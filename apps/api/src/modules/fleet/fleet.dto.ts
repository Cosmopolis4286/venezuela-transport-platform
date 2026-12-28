import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  SEAT_LAYOUT_LIMITS,
  TRANSPORT_MODES,
  BOAT_MAX_PASSENGERS,
  VEHICLE_AMENITIES,
  VEHICLE_BODIES,
  VEHICLE_AVAILABILITIES,
  VEHICLE_FILTERS,
  VEHICLE_IMPORT_MAX_ROWS,
  VEHICLE_YEAR_MIN,
  type LayoutDriver,
  type LayoutSeat,
  type SeatLayoutInput,
  type SetVehicleAvailabilityRequest,
  type TransportMode,
  type VehicleAvailability,
  type VehicleDocumentInput,
  type VehicleFilter,
  type VehicleImportRequest,
  type VehicleImportRow,
  type VehicleAmenity,
  type VehicleBody,
  type VehicleInput,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class LayoutSeatDto implements LayoutSeat {
  @ApiProperty({ example: '12' })
  @IsString()
  @Length(1, 4)
  number!: string;

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  @Max(SEAT_LAYOUT_LIMITS.maxDecks - 1)
  deck!: number;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(0)
  @Max(SEAT_LAYOUT_LIMITS.maxRows - 1)
  row!: number;

  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(0)
  @Max(SEAT_LAYOUT_LIMITS.maxColumns - 1)
  column!: number;
}

export class LayoutDriverDto implements LayoutDriver {
  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  @Max(SEAT_LAYOUT_LIMITS.maxRows - 1)
  row!: number;

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  @Max(SEAT_LAYOUT_LIMITS.maxColumns - 1)
  column!: number;
}

/** Shape checks only; `layoutProblem()` validates the layout as a whole. */
export class SeatLayoutDto implements SeatLayoutInput {
  @ApiProperty({ example: 'Buscama 2-1' })
  @IsString()
  @Length(2, 80)
  name!: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(SEAT_LAYOUT_LIMITS.maxDecks)
  decks!: number;

  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(1)
  @Max(SEAT_LAYOUT_LIMITS.maxRows)
  rows!: number;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(SEAT_LAYOUT_LIMITS.minColumns)
  @Max(SEAT_LAYOUT_LIMITS.maxColumns)
  columns!: number;

  @ApiProperty({ type: [LayoutSeatDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SEAT_LAYOUT_LIMITS.maxSeats)
  @ValidateNested({ each: true })
  @Type(() => LayoutSeatDto)
  seats!: LayoutSeatDto[];

  @ApiPropertyOptional({ enum: VEHICLE_BODIES, nullable: true })
  @IsOptional()
  @IsIn(VEHICLE_BODIES)
  body?: VehicleBody | null;

  @ApiPropertyOptional({ type: LayoutDriverDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => LayoutDriverDto)
  driver?: LayoutDriverDto | null;
}

export class UpdateSeatLayoutDto extends PartialType(SeatLayoutDto) {}

/** `plateProblem()` validates the plate itself. */
export class VehicleDto implements VehicleInput {
  @ApiProperty({ example: 'AB123CD' })
  @IsString()
  @Length(1, 20)
  plate!: string;

  @ApiProperty({
    required: false,
    enum: TRANSPORT_MODES,
    description: "Only on creation; defaults to the organization's first mode",
  })
  @IsOptional()
  @IsIn(TRANSPORT_MODES)
  mode?: TransportMode;

  @ApiProperty({ required: false, nullable: true, example: 'Unidad 12 · Encava 610' })
  @IsOptional()
  @IsString()
  @Length(0, 80)
  label?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsUUID()
  seatLayoutId?: string | null;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiProperty({ required: false, nullable: true, example: 'Encava' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  brand?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'E-610' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  model?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'Blanco' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  color?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'José Rojas' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  partnerName?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 2018 })
  @IsOptional()
  @IsInt()
  @Min(VEHICLE_YEAR_MIN)
  @Max(2100)
  year?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 12,
    description: 'Boats only (ADR-202)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(BOAT_MAX_PASSENGERS)
  passengerCapacity?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 12,
    description: 'Boats only (ADR-202)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(BOAT_MAX_PASSENGERS)
  lifeJackets?: number | null;

  @ApiProperty({
    required: false,
    enum: VEHICLE_AMENITIES,
    isArray: true,
    description: 'What the unit offers passengers; the list replaces the previous one (ADR-279)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VEHICLE_AMENITIES.length)
  @IsIn(VEHICLE_AMENITIES, { each: true })
  amenities?: VehicleAmenity[];

  @ApiProperty({ required: false, description: 'Only on PATCH: retires the vehicle (ADR-197)' })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

/** The mode is fixed once the vehicle is registered. */
export class UpdateVehicleDto extends PartialType(OmitType(VehicleDto, ['mode'] as const)) {}

export class VehicleDocumentDto implements VehicleDocumentInput {
  @ApiProperty({ example: 'RCV-2026-004512' })
  @IsString()
  @Length(1, 60)
  number!: string;

  @ApiProperty({ example: '2027-03-31', description: 'Last valid day' })
  @IsCalendarDate({ message: 'expiresOn must look like 2027-03-31' })
  expiresOn!: string;
}

export class SetVehicleAvailabilityDto implements SetVehicleAvailabilityRequest {
  @ApiProperty({ enum: VEHICLE_AVAILABILITIES })
  @IsIn(VEHICLE_AVAILABILITIES)
  availability!: VehicleAvailability;

  @ApiPropertyOptional({ example: 'Se partió la correa; el mecánico llega mañana' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class VehicleListQueryDto {
  @ApiPropertyOptional({ description: 'Plate, name or owner', example: 'AB12' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({ enum: VEHICLE_FILTERS })
  @IsOptional()
  @IsIn(VEHICLE_FILTERS)
  filter?: VehicleFilter;
}

export class VehicleImportRowDto implements VehicleImportRow {
  @ApiProperty({ example: 'AB123CD' })
  @IsString()
  @Length(1, 20)
  plate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  brand?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  model?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  color?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(VEHICLE_YEAR_MIN)
  @Max(2100)
  year?: number | null;
}

export class VehicleImportDto implements VehicleImportRequest {
  @ApiProperty({ type: [VehicleImportRowDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(VEHICLE_IMPORT_MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => VehicleImportRowDto)
  rows!: VehicleImportRowDto[];
}

export class OutOfServiceQueryDto {
  @ApiPropertyOptional({ example: '2026-03', description: 'Month, Venezuelan time' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must look like 2026-03' })
  month?: string;
}
