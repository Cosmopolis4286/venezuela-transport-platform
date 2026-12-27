import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  CURRENCIES,
  MAX_HEADWAY_MINUTES,
  MAX_HOLD_MINUTES,
  MAX_MOTORCYCLE_KM,
  MIN_HOLD_MINUTES,
  MIN_HEADWAY_MINUTES,
  ROUTE_STATUSES,
  SERVICE_CLASSES,
  STOP_KINDS,
  ZONE_STATUSES,
  COMMISSION_PATTERN,
  NETWORK_IMPORT_MAX_CHARS,
  type NetworkImportRequest,
  PAYEES,
  ROUTE_SCOPES,
  type Payee,
  type RouteScope,
  TRANSPORT_MODES,
  type ChangeRouteStatusRequest,
  type OperatingZoneInput,
  type ZoneStatus,
  type Currency,
  type Fare,
  type ReplaceFaresRequest,
  type RouteInput,
  type RouteStatus,
  type ScheduleInput,
  type ServiceClass,
  type StopInput,
  type StopKind,
  type TransportMode,
  type UpdateRiverTransportRequest,
  type SetOfficialFareRequest,
  type CreateClosureRequest,
  CLOSURE_REASON_MAX,
  CLOSURE_REASON_MIN,
  LIVE_MAP_VISIBILITIES,
  LIVE_SHARINGS,
  type LiveMapVisibility,
  type LiveSharing,
  VEHICLE_AMENITIES,
  type VehicleAmenity,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { DiffersFrom } from '../../common/validators/differs-from.js';
import { MAX_MINUTES_FROM_ORIGIN } from './departures.js';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;
const AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;

export class StopDto implements StopInput {
  @ApiProperty({ enum: STOP_KINDS })
  @IsIn(STOP_KINDS)
  kind!: StopKind;

  @ApiProperty({ example: 'Terminal La Bandera' })
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ example: 'Caracas' })
  @IsString()
  @Length(2, 80)
  city!: string;

  @ApiProperty({ example: 'Distrito Capital' })
  @IsString()
  @Length(2, 60)
  state!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @ApiPropertyOptional({ example: 10.4806, nullable: true })
  @IsOptional()
  @IsLatitude()
  latitude?: number | null;

  @ApiPropertyOptional({ example: -66.9036, nullable: true })
  @IsOptional()
  @IsLongitude()
  longitude?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  operatorOrganizationId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Omitted on create: taken from the location',
  })
  @IsOptional()
  @IsUUID()
  zoneId?: string | null;
}

export class UpdateStopDto extends PartialType(StopDto) {}

export class StopSearchQueryDto {
  /** Matches the name or the city, case-insensitive. */
  @ApiPropertyOptional({ example: 'maracaibo' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: STOP_KINDS })
  @IsOptional()
  @IsIn(STOP_KINDS)
  kind?: StopKind;

  /** Only the stops of this zone (stretch rides and trip packs pick both stops in one zone). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  zoneId?: string;
}

export class RouteStopDto {
  @ApiProperty()
  @IsUUID()
  stopId!: string;

  @ApiProperty({ example: 0, description: 'Travel time from the origin; 0 for the origin' })
  @IsInt()
  @Min(0)
  @Max(MAX_MINUTES_FROM_ORIGIN)
  minutesFromOrigin!: number;
}

export class RouteDto implements RouteInput {
  @ApiProperty({ example: 'Caracas – Maracaibo' })
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ type: [RouteStopDto], description: 'Ordered from origin to destination' })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => RouteStopDto)
  stops!: RouteStopDto[];

  @ApiPropertyOptional({ enum: ROUTE_SCOPES, default: 'interurban' })
  @IsOptional()
  @IsIn(ROUTE_SCOPES)
  scope?: RouteScope;

  @ApiPropertyOptional({ enum: PAYEES, nullable: true, description: 'Null: default for the scope' })
  @IsOptional()
  @IsIn([...PAYEES, null])
  payeeOverride?: Payee | null;

  @ApiPropertyOptional({
    example: '0.70',
    nullable: true,
    description: 'Extra per passenger to pick them up at their door; null turns it off',
  })
  @IsOptional()
  @ValidateIf((o: { doorPickupSurcharge?: string | null }) => o.doorPickupSurcharge !== null)
  @Matches(AMOUNT, {
    message: 'doorPickupSurcharge must be a positive decimal with up to 2 decimals',
  })
  doorPickupSurcharge?: string | null;

  @ApiPropertyOptional({
    example: '410.5',
    nullable: true,
    description: 'Kilometers of the route (ADR-200); null clears it',
  })
  @IsOptional()
  @ValidateIf((o: { distanceKm?: string | null }) => o.distanceKm !== null)
  @Matches(/^(?!0+(\.0)?$)\d{1,5}(\.\d)?$/, {
    message: 'distanceKm must be a positive number with up to 1 decimal',
  })
  distanceKm?: string | null;

  @ApiPropertyOptional({ description: 'Its drivers may publish departures (ADR-056)' })
  @IsOptional()
  @IsBoolean()
  driverDepartures?: boolean;

  @ApiPropertyOptional({ enum: LIVE_MAP_VISIBILITIES, description: 'Who sees the cars (ADR-062)' })
  @IsOptional()
  @IsIn(LIVE_MAP_VISIBILITIES)
  liveMap?: LiveMapVisibility;

  @ApiPropertyOptional({ enum: LIVE_SHARINGS, description: 'How drivers share their position' })
  @IsOptional()
  @IsIn(LIVE_SHARINGS)
  liveSharing?: LiveSharing;

  @ApiPropertyOptional({
    enum: TRANSPORT_MODES,
    description: "Only on creation; defaults to the organization's first mode",
  })
  @IsOptional()
  @IsIn(TRANSPORT_MODES)
  mode?: TransportMode;
}

/** The mode is fixed once the route exists. */
export class UpdateRouteDto extends PartialType(OmitType(RouteDto, ['mode'] as const)) {}

export class RouteStatusDto implements ChangeRouteStatusRequest {
  @ApiProperty({ enum: ROUTE_STATUSES })
  @IsIn(ROUTE_STATUSES)
  status!: RouteStatus;
}

export class FareDto implements Fare {
  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ example: '25.00' })
  @IsString()
  @Matches(AMOUNT, { message: 'amount must be a positive decimal with up to 2 decimals' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;
}

export class ReplaceFaresDto implements ReplaceFaresRequest {
  @ApiProperty({ type: [FareDto] })
  @IsArray()
  @ArrayMaxSize(780)
  @ValidateNested({ each: true })
  @Type(() => FareDto)
  fares!: FareDto[];
}

export class ScheduleDto implements ScheduleInput {
  @ApiProperty({ example: '08:30', description: 'Local time at the origin (America/Caracas)' })
  @Matches(TIME_OF_DAY, { message: 'departureTime must be HH:MM' })
  departureTime!: string;

  @ApiProperty({ example: [1, 2, 3, 4, 5], description: '0 = Sunday … 6 = Saturday' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek!: number[];

  @ApiProperty({ example: '2026-11-01' })
  @IsCalendarDate({ message: 'validFrom must be YYYY-MM-DD' })
  validFrom!: string;

  @ApiPropertyOptional({ example: '2027-01-31', nullable: true })
  @IsOptional()
  @IsCalendarDate({ message: 'validUntil must be YYYY-MM-DD' })
  validUntil?: string | null;

  @ApiProperty({ enum: SERVICE_CLASSES })
  @IsIn(SERVICE_CLASSES)
  serviceClass!: ServiceClass;

  @ApiPropertyOptional({
    enum: VEHICLE_AMENITIES,
    isArray: true,
    description: 'What the line promises on this service (ADR-282)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(VEHICLE_AMENITIES.length)
  @IsIn(VEHICLE_AMENITIES, { each: true })
  amenities?: VehicleAmenity[];

  @ApiPropertyOptional({ example: 42, description: 'Required without a seat layout' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  seats?: number;

  @ApiPropertyOptional({ nullable: true, description: 'Seat layout of this organization' })
  @IsOptional()
  @IsUUID()
  seatLayoutId?: string | null;

  @ApiPropertyOptional({
    example: 15,
    nullable: true,
    description: 'Frequency service: a unit every N minutes (open tickets, no seat map)',
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_HEADWAY_MINUTES)
  @Max(MAX_HEADWAY_MINUTES)
  headwayMinutes?: number | null;

  @ApiPropertyOptional({ example: '20:00', nullable: true, description: 'Last unit of the day' })
  @IsOptional()
  @Matches(TIME_OF_DAY, { message: 'lastDepartureTime must be HH:MM' })
  lastDepartureTime?: string | null;

  @ApiPropertyOptional({
    example: 4,
    nullable: true,
    description:
      '"Sale cuando se llena": leaves once this many passengers paid (2 up to the seats)',
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(100)
  minPassengers?: number | null;

  @ApiPropertyOptional({
    description: 'A passenger may pay the free seats to leave now (ADR-219); cars of up to 8 seats',
  })
  @IsOptional()
  @IsBoolean()
  allowEmptySeats?: boolean;

  @ApiPropertyOptional({
    example: 100,
    nullable: true,
    description: 'Price of each empty seat, % of the fare (50 to 100); null: the platform default',
  })
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(100)
  emptySeatsPercent?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateScheduleDto extends PartialType(ScheduleDto) {}

export class DepartureSearchQueryDto {
  @ApiProperty({ description: 'Stop where the passenger boards' })
  @IsUUID()
  from!: string;

  @ApiProperty({ description: 'Stop where the passenger gets off' })
  @IsUUID()
  to!: string;

  @ApiProperty({ example: '2026-11-20', description: 'Local date of departure from `from`' })
  @IsCalendarDate({ message: 'date must be YYYY-MM-DD' })
  date!: string;

  @ApiPropertyOptional({ enum: TRANSPORT_MODES, description: 'Only this kind of vehicle' })
  @IsOptional()
  @IsIn(TRANSPORT_MODES)
  mode?: TransportMode;
}

export class OperatingZoneDto implements OperatingZoneInput {
  @ApiProperty({ example: 'Eje Casacoima – San Félix' })
  @IsString()
  @Length(2, 80)
  name!: string;

  @ApiProperty({ example: 'san-felix' })
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'slug: lower-case letters, digits and hyphens' })
  @Length(2, 60)
  slug!: string;

  @ApiPropertyOptional({ enum: ZONE_STATUSES })
  @IsOptional()
  @IsIn(ZONE_STATUSES)
  status?: ZoneStatus;

  @ApiPropertyOptional({ enum: CURRENCIES })
  @IsOptional()
  @IsIn(CURRENCIES)
  defaultCurrency?: Currency;

  @ApiPropertyOptional({ example: '15.00', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(COMMISSION_PATTERN, {
    message: 'commissionRate must be a percentage between 0 and 100 with up to 2 decimals',
  })
  commissionRate?: string | null;

  @ApiPropertyOptional({ example: 30, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(MIN_HOLD_MINUTES)
  @Max(MAX_HOLD_MINUTES)
  holdMinutes?: number | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  motorcyclesAllowed?: boolean;

  @ApiPropertyOptional({ example: 30, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MOTORCYCLE_KM)
  motorcycleMaxKm?: number | null;

  @ApiPropertyOptional({ example: 8.29, nullable: true })
  @IsOptional()
  @IsLatitude()
  latitude?: number | null;

  @ApiPropertyOptional({ example: -62.64, nullable: true })
  @IsOptional()
  @IsLongitude()
  longitude?: number | null;

  @ApiPropertyOptional({ example: 40, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  radiusKm?: number | null;
}

export class UpdateOperatingZoneDto extends PartialType(OperatingZoneDto) {}

export class NearbyStopsQueryDto {
  @ApiProperty({ example: 8.3 })
  @Type(() => Number)
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -62.7 })
  @Type(() => Number)
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional({ example: 25, description: 'Search radius (km), 1–200; default 25' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  radiusKm?: number;

  @ApiPropertyOptional({ enum: STOP_KINDS })
  @IsOptional()
  @IsIn(STOP_KINDS)
  kind?: StopKind;
}

/** The official fare of a stretch and vehicle type, in US$ (ADR-060). */
export class SetOfficialFareDto implements SetOfficialFareRequest {
  @ApiProperty({ type: [String], description: 'The two ends of the stretch (either order)' })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(2)
  @IsUUID('all', { each: true })
  stopIds!: [string, string];

  @ApiProperty({ enum: TRANSPORT_MODES })
  @IsIn(TRANSPORT_MODES)
  mode!: TransportMode;

  @ApiProperty({ example: '2.30', description: 'US$' })
  @Matches(AMOUNT, { message: 'amount must be a positive decimal with up to 2 decimals' })
  amount!: string;

  @ApiPropertyOptional({ example: 'Ordenanza de la alcaldía, noviembre 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CreateClosureDto implements CreateClosureRequest {
  @ApiProperty({ example: '2026-12-25', description: 'Day the vehicle leaves the origin' })
  @IsCalendarDate()
  serviceDate!: string;

  @ApiPropertyOptional({ description: 'One departure; omit to close the whole route that day' })
  @IsOptional()
  @IsUUID()
  scheduleId?: string;

  @ApiProperty({ minLength: CLOSURE_REASON_MIN, maxLength: CLOSURE_REASON_MAX })
  @IsString()
  @Length(CLOSURE_REASON_MIN, CLOSURE_REASON_MAX + 20)
  reason!: string;
}

export class NetworkImportDto implements NetworkImportRequest {
  @IsString()
  @MaxLength(NETWORK_IMPORT_MAX_CHARS)
  csv!: string;

  @IsBoolean()
  apply!: boolean;
}

export class UpdateRiverTransportDto implements UpdateRiverTransportRequest {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
