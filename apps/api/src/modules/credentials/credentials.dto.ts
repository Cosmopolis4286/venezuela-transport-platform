import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  IssueStaffCredentialRequest,
  RevokeStaffCredentialRequest,
  VerifyStaffCredentialRequest,
  VerifyVehicleRequest,
} from '@vtp/shared-types';
import { IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';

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
