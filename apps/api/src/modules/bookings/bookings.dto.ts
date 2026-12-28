import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BUYER_ID_TYPES,
  IDENTITY_DOCUMENT_TYPES,
  MAX_SEATS_PER_BOOKING,
  type OfflineBoardingReviewDecision,
  type BuyerIdType,
  type CreateBookingRequest,
  type EmailTicketsRequest,
  type LookupBookingRequest,
  type InvoiceBuyer,
  type OfflineBoarding,
  type OfflineBoardingsRequest,
  type SeatPickRequest,
  type SetBookingBillingRequest,
  type IdentityDocumentType,
  type PassengerInput,
  type PickupRequest,
  type BookWeekRequest,
  type WeekLeg,
  PROBLEM_KINDS,
  PROBLEM_STATUSES,
  PROBLEM_TEXT_MAX,
  type CreateProblemFollowUpRequest,
  type CreateProblemReportRequest,
  type ProblemKind,
  type ProblemStatus,
  type ResolveProblemReportRequest,
  type RecordWalkInRequest,
  type VoidWalkInRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
  ValidateNested,
  IsLatitude,
  IsLongitude,
  MaxLength,
} from 'class-validator';
import { DiffersFrom } from '../../common/validators/differs-from.js';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class TripQueryDto {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20', description: 'Date the vehicle leaves the route origin' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty()
  @IsUUID()
  from!: string;

  @ApiProperty()
  @IsUUID()
  to!: string;
}

export class RecordWalkInDto implements RecordWalkInRequest {
  @ApiProperty({ example: 'María' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Pérez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiPropertyOptional({ enum: IDENTITY_DOCUMENT_TYPES })
  @IsOptional()
  @IsIn(IDENTITY_DOCUMENT_TYPES)
  documentType?: IdentityDocumentType;

  @ApiPropertyOptional({ example: '12345678' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9.\- ]{4,20}$/, { message: 'documentNumber is not valid' })
  documentNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  fromStopId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  toStopId?: string;
}

export class VoidWalkInDto implements VoidWalkInRequest {
  @ApiProperty({ example: 'La anoté dos veces' })
  @IsString()
  @Length(3, 200)
  reason!: string;
}

export class PassengerDto implements PassengerInput {
  @ApiPropertyOptional({ example: '12', description: 'Omitted on open tickets (frequency)' })
  @IsOptional()
  @IsString()
  @Length(1, 4)
  seatNumber?: string;

  @ApiProperty({ example: 'María' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Pérez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiProperty({ enum: IDENTITY_DOCUMENT_TYPES })
  @IsIn(IDENTITY_DOCUMENT_TYPES)
  documentType!: IdentityDocumentType;

  @ApiProperty({ example: '12345678' })
  @IsString()
  @Matches(/^[A-Za-z0-9.\- ]{4,20}$/, { message: 'documentNumber is not valid' })
  documentNumber!: string;

  @ApiPropertyOptional({
    example: '2012-05-30',
    description: 'Only for a passenger under 18; without it the passenger is an adult (ADR-247)',
  })
  @IsOptional()
  @IsCalendarDate({ message: 'birthDate must be YYYY-MM-DD' })
  birthDate?: string;
}

/** Where to pick the passengers up at their door (ADR-054). */
export class PickupDto implements PickupRequest {
  @ApiProperty({ example: 'Calle principal, frente a la bodega amarilla' })
  @IsString()
  @Length(5, 200)
  reference!: string;

  @ApiPropertyOptional({ example: 8.33 })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: -62.43 })
  @IsOptional()
  @IsLongitude()
  longitude?: number;
}

export class CreateBookingDto implements CreateBookingRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ type: [PassengerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SEATS_PER_BOOKING)
  @ValidateNested({ each: true })
  @Type(() => PassengerDto)
  passengers!: PassengerDto[];

  @ApiPropertyOptional({
    example: '+58 412 123 4567',
    description: 'Phone or WhatsApp to reach the buyer',
  })
  @IsOptional()
  @Matches(/^[+\d\s().-]{7,20}$/, { message: 'contactPhone is not a valid phone number' })
  contactPhone?: string;
  @ApiPropertyOptional({ description: 'One random value per purchase attempt (ADR-183)' })
  @IsOptional()
  @IsString()
  @Length(16, 64)
  idempotencyKey?: string;

  @ApiPropertyOptional({ description: 'Token of the seat picks to take over (ADR-175)' })
  @IsOptional()
  @IsString()
  @Length(16, 64)
  pickToken?: string;

  @ApiPropertyOptional({ description: 'Pay with this trip pack of yours (ADR-028)' })
  @IsOptional()
  @IsUUID()
  tripPackId?: string;

  @ApiPropertyOptional({ description: 'Pick the passengers up at their door (ADR-054)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PickupDto)
  pickup?: PickupDto;

  @ApiPropertyOptional({
    description:
      'The buyer authorizes the minors of 12 to 17 who travel without an adult in the booking (ADR-247)',
  })
  @IsOptional()
  @IsBoolean()
  minorAuthorization?: boolean;

  @ApiPropertyOptional({ description: 'Also pay every free seat of the stretch (ADR-219)' })
  @IsOptional()
  @IsBoolean()
  buyEmptySeats?: boolean;

  @ApiPropertyOptional({ example: '24.00', description: 'The empty-seats price the buyer saw' })
  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'expectedEmptyFares must be an amount' })
  expectedEmptyFares?: string;
}

export class SeatPickDto implements SeatPickRequest {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'serviceDate must be YYYY-MM-DD' })
  serviceDate!: string;

  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ description: 'Random token of this browser or phone' })
  @IsString()
  @Length(16, 64)
  holder!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(MAX_SEATS_PER_BOOKING)
  @IsString({ each: true })
  @Length(1, 4, { each: true })
  seats!: string[];
}

export class TripsDateQueryDto {
  @ApiProperty({ example: '2026-11-20' })
  @IsCalendarDate({ message: 'date must be YYYY-MM-DD' })
  date!: string;
}

/** Either `qr`, or `bookingCode` with `seatNumber` (typed by hand). */
export class ValidateTicketDto {
  @ApiPropertyOptional({ example: 'VTP1.6f1c…', description: 'Payload read from the ticket QR' })
  @ValidateIf((o: ValidateTicketDto) => o.bookingCode === undefined && o.pin === undefined)
  @IsString()
  @Length(1, 100)
  qr?: string;

  @ApiPropertyOptional({ example: 'VTP-7K3QXA' })
  @ValidateIf((o: ValidateTicketDto) => o.qr === undefined && o.pin === undefined)
  @Matches(/^(VTP-?)?[A-Za-z0-9]{6}$/i, { message: 'bookingCode is not valid' })
  bookingCode?: string;

  @ApiPropertyOptional({ example: '12' })
  @ValidateIf((o: ValidateTicketDto) => o.qr === undefined && o.pin === undefined)
  @IsString()
  @Length(1, 4)
  seatNumber?: string;

  @ApiPropertyOptional({ example: '4821', description: 'Ticket PIN, with tripId (ADR-052)' })
  @ValidateIf((o: ValidateTicketDto) => o.pin !== undefined)
  @Matches(/^\s*\d{4}\s*$/, { message: 'pin must be 4 digits' })
  pin?: string;

  @ApiPropertyOptional({ description: 'The departure the PIN belongs to' })
  @ValidateIf((o: ValidateTicketDto) => o.pin !== undefined)
  @IsUUID()
  tripId?: string;
}

export class OfflineBoardingDto implements OfflineBoarding {
  @ApiProperty()
  @IsUUID()
  ticketId!: string;

  @ApiProperty({ example: '2026-11-22T13:05:00.000Z', description: 'When it was scanned' })
  @IsISO8601()
  boardedAt!: string;
}

/** Boardings checked without signal (ADR-049), sent when the signal is back. */
export class OfflineBoardingsDto implements OfflineBoardingsRequest {
  @ApiProperty({ type: [OfflineBoardingDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => OfflineBoardingDto)
  boardings!: OfflineBoardingDto[];

  @ApiPropertyOptional({ description: 'The installation that scanned them (ADR-193)' })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/)
  deviceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceLabel?: string;
}

export class ReviewOfflineBoardingIncidentDto {
  @ApiProperty({ enum: ['accepted_as_reported', 'not_accepted'] })
  @IsIn(['accepted_as_reported', 'not_accepted'])
  decision!: OfflineBoardingReviewDecision;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @Length(3, 500)
  notes!: string;
}

export class BoardingIssuesQueryDto {
  @ApiPropertyOptional({ example: '2026-11-22' })
  @IsOptional()
  @IsCalendarDate({ message: 'date must be YYYY-MM-DD' })
  date?: string;
}

export class BillingDto implements InvoiceBuyer {
  @ApiProperty({ example: 'Inversiones Pérez, C.A.' })
  @IsString()
  @Length(2, 200)
  name!: string;

  @ApiProperty({ enum: BUYER_ID_TYPES })
  @IsIn(BUYER_ID_TYPES)
  idType!: BuyerIdType;

  @ApiProperty({ example: '12345678-9' })
  @Matches(/^[0-9A-Za-z-]{4,20}$/, { message: 'idNumber must be 4 to 20 letters or digits' })
  idNumber!: string;

  @ApiProperty({ nullable: true, example: 'Av. Bolívar, Valencia' })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Length(0, 300)
  address!: string | null;
}

export class SetBookingBillingDto implements SetBookingBillingRequest {
  @ApiProperty({ type: BillingDto, nullable: true, description: 'null: the first passenger' })
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => BillingDto)
  billing!: BillingDto | null;
}

export class WeekLegDto implements WeekLeg {
  @ApiProperty()
  @IsUUID()
  scheduleId!: string;

  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;
}

/** "Abono semanal" (ADR-057): Monday to Friday with a trip pack. */
export class BookWeekDto implements BookWeekRequest {
  @ApiPropertyOptional({ example: '2026-12-07', description: 'Monday; default: the next one' })
  @IsOptional()
  @IsCalendarDate({ message: 'weekStart must be YYYY-MM-DD' })
  weekStart?: string;

  @ApiProperty({ type: WeekLegDto })
  @ValidateNested()
  @Type(() => WeekLegDto)
  outbound!: WeekLegDto;

  @ApiPropertyOptional({ type: WeekLegDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => WeekLegDto)
  return?: WeekLegDto;

  @ApiProperty({ type: PassengerDto })
  @ValidateNested()
  @Type(() => PassengerDto)
  passenger!: PassengerDto;
}

export class CreateProblemReportDto implements CreateProblemReportRequest {
  @ApiProperty({ enum: PROBLEM_KINDS })
  @IsIn(PROBLEM_KINDS)
  kind!: ProblemKind;

  @ApiPropertyOptional({ example: 'Me cobraron 3 dólares y la tarifa es 2.30' })
  @IsOptional()
  @IsString()
  @MaxLength(PROBLEM_TEXT_MAX)
  comment?: string;
}

export class CreateProblemFollowUpDto implements CreateProblemFollowUpRequest {
  @ApiProperty({ example: 'Sigo sin recibir la diferencia' })
  @IsString()
  @MaxLength(PROBLEM_TEXT_MAX)
  body!: string;
}

export class ResolveProblemReportDto implements ResolveProblemReportRequest {
  @ApiProperty({ example: 'Hablamos con el conductor y te devolvemos la diferencia' })
  @IsString()
  @MaxLength(PROBLEM_TEXT_MAX)
  resolution!: string;
}

export class ProblemReportsQueryDto {
  @ApiPropertyOptional({ enum: PROBLEM_STATUSES, default: 'open' })
  @IsOptional()
  @IsIn(PROBLEM_STATUSES)
  status?: ProblemStatus;
}

export class LookupBookingDto implements LookupBookingRequest {
  @ApiProperty({ example: 'VTP-7K3QXA' })
  @IsString()
  @Length(4, 20)
  code!: string;

  @ApiProperty({ example: '12345678', description: 'ID number of any passenger of the booking' })
  @IsString()
  @Length(5, 30)
  documentNumber!: string;
}

export class EmailTicketsDto implements EmailTicketsRequest {
  @ApiProperty({ example: 'viajera@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ enum: ['es', 'en', 'pt-BR'] })
  @IsOptional()
  @IsIn(['es', 'en', 'pt-BR'])
  locale?: 'es' | 'en' | 'pt-BR';
}
