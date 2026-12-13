import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  INSPECTION_ITEMS,
  INSPECTION_OUTCOMES,
  type InspectionItem,
  type InspectionOutcome,
  type RecordInspectionRequest,
  type IssueStaffCredentialRequest,
  RevokeStaffCredentialRequest,
  VerifyStaffCredentialRequest,
  VerifyVehicleRequest,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

export class IssueStaffCredentialDto implements IssueStaffCredentialRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  organizationId!: string;
}

export class RevokeStaffCredentialDto implements RevokeStaffCredentialRequest {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class VerifyStaffCredentialDto implements VerifyStaffCredentialRequest {
  @ApiProperty({ description: 'The text read from the staff QR (`VTPS1.<token>`).' })
  @IsString()
  @Length(10, 100)
  qr!: string;
}

export class VerifyVehicleDto implements VerifyVehicleRequest {
  @ApiProperty({ description: 'The text read from the vehicle QR (`VTPV1.<token>`).' })
  @IsString()
  @Length(10, 100)
  qr!: string;
}

export class RecordInspectionDto implements RecordInspectionRequest {
  @ApiProperty({ description: 'The text read from the vehicle QR (`VTPV1.<token>`).' })
  @IsString()
  @Length(10, 100)
  qr!: string;

  @ApiProperty({ enum: INSPECTION_OUTCOMES })
  @IsIn(INSPECTION_OUTCOMES)
  outcome!: InspectionOutcome;

  @ApiPropertyOptional({ enum: INSPECTION_ITEMS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(INSPECTION_ITEMS.length)
  @IsIn(INSPECTION_ITEMS, { each: true })
  problems?: InspectionItem[];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
