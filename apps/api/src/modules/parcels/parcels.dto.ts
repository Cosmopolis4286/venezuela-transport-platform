import { ApiProperty } from '@nestjs/swagger';
import {
  CURRENCIES,
  PARCEL_DESCRIPTION_MAX,
  PARCEL_MOVES,
  PARCEL_PAYERS,
  PARCEL_SIZES,
  PARCEL_STATUSES,
  type Currency,
  type CreateParcelRequest,
  type ParcelDeliverRequest,
  type ParcelMove,
  type ParcelMoveRequest,
  type ParcelPayer,
  type ParcelSize,
  type ParcelStatus,
} from '@vtp/shared-types';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import { DiffersFrom } from '../../common/validators/differs-from.js';

const PHONE = /^\+?[0-9][0-9 ()-]{6,18}$/;

export class CreateParcelDto implements CreateParcelRequest {
  @ApiProperty()
  @IsUUID()
  routeId!: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tripId?: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  scheduleId?: string;

  @ApiProperty({ required: false, example: '2026-12-23' })
  @IsOptional()
  @Matches(/^\\d{4}-\\d{2}-\\d{2}$/)
  serviceDate?: string;

  @ApiProperty()
  @IsUUID()
  fromStopId!: string;

  @ApiProperty()
  @IsUUID()
  @DiffersFrom('fromStopId')
  toStopId!: string;

  @ApiProperty({ example: 'María Pérez' })
  @IsString()
  @Length(2, 80)
  senderName!: string;

  @ApiProperty({ example: '0414-1234567' })
  @Matches(PHONE, { message: 'senderPhone must be a phone number' })
  senderPhone!: string;

  @ApiProperty({ example: 'José Rojas' })
  @IsString()
  @Length(2, 80)
  receiverName!: string;

  @ApiProperty({ example: '0424-7654321' })
  @Matches(PHONE, { message: 'receiverPhone must be a phone number' })
  receiverPhone!: string;

  @ApiProperty({ example: 'Caja con repuestos' })
  @IsString()
  @Length(3, PARCEL_DESCRIPTION_MAX)
  description!: string;

  @ApiProperty({ enum: PARCEL_SIZES })
  @IsIn(PARCEL_SIZES)
  size!: ParcelSize;

  @ApiProperty({ example: '3.50' })
  @Matches(/^\d{1,8}([.,]\d{1,2})?$/, { message: 'amount must look like 3.50' })
  amount!: string;

  @ApiProperty({ enum: CURRENCIES })
  @IsIn(CURRENCIES)
  currency!: Currency;

  @ApiProperty({ enum: PARCEL_PAYERS })
  @IsIn(PARCEL_PAYERS)
  payer!: ParcelPayer;
}

export class ParcelMoveDto implements ParcelMoveRequest {
  @ApiProperty({ enum: PARCEL_MOVES })
  @IsIn(PARCEL_MOVES)
  to!: ParcelMove;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Length(3, 200)
  reason?: string;
}

export class ParcelDeliverDto implements ParcelDeliverRequest {
  @ApiProperty({ example: '4821' })
  @Matches(/^\d{4}$/, { message: 'pin must be 4 digits' })
  pin!: string;
}

export class ParcelsQueryDto {
  @ApiProperty({ required: false, enum: PARCEL_STATUSES })
  @IsOptional()
  @IsIn(PARCEL_STATUSES)
  status?: ParcelStatus;
}
