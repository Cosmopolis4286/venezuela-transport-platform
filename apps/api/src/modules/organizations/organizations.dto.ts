import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ORGANIZATION_DOCUMENT_KINDS,
  ORGANIZATION_ROLES,
  ORGANIZATION_STATUSES,
  IDENTITY_DOCUMENT_TYPES,
  ON_DEMAND_MODES,
  ORGANIZATION_TYPES,
  type CreateAccessCodeRequest,
  type CreateIndependentAccessCodeRequest,
  type IdentityDocumentType,
  type OnDemandMode,
  type CreateIndependentLineRequest,
  type CreateInvitationRequest,
  type CreateOrganizationRequest,
  type OrganizationDocumentKind,
  type OrganizationRole,
  type OrganizationStatus,
  type OrganizationType,
  type ReviewOrganizationDocumentRequest,
  type ReviewOrganizationRequest,
  type UpdateMemberRoleRequest,
  type UpdateOrganizationRequest,
  type UseAccessCodeRequest,
} from '@vtp/shared-types';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';
import { Equals, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';

export class CreateOrganizationDto implements CreateOrganizationRequest {
  @ApiProperty({ enum: ORGANIZATION_TYPES })
  @IsIn(ORGANIZATION_TYPES)
  type!: OrganizationType;

  @ApiProperty({ example: 'Expresos del Llano C.A.' })
  @IsString()
  @Length(2, 160)
  legalName!: string;

  @ApiPropertyOptional({ example: 'Expresos del Llano' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tradeName?: string;

  @ApiProperty({ example: 'J-12345678-9' })
  @IsString()
  @MaxLength(20)
  rif!: string;

  @ApiPropertyOptional({ example: '0212-5551234' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: 'Lara' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  state?: string;

  @ApiPropertyOptional({ example: 'Barquisimeto' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;
}

export class UpdateOrganizationDto implements UpdateOrganizationRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 160)
  legalName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tradeName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;
}

export class CreateInvitationDto implements CreateInvitationRequest {
  @ApiProperty({ enum: ['email', 'phone'] })
  @IsIn(['email', 'phone'])
  contactKind!: 'email' | 'phone';

  @ApiProperty({ example: '0414-1234567' })
  @IsString()
  @Length(3, 254)
  destination!: string;

  @ApiProperty({ enum: ORGANIZATION_ROLES })
  @IsIn(ORGANIZATION_ROLES)
  role!: OrganizationRole;
}

export class UpdateMemberRoleDto implements UpdateMemberRoleRequest {
  @ApiProperty({ enum: ORGANIZATION_ROLES })
  @IsIn(ORGANIZATION_ROLES)
  role!: OrganizationRole;
}

export class ReviewOrganizationDto implements ReviewOrganizationRequest {
  @ApiProperty({ enum: ['approve', 'reject', 'suspend'] })
  @IsIn(['approve', 'reject', 'suspend'])
  decision!: 'approve' | 'reject' | 'suspend';

  @ApiPropertyOptional({ description: 'Required for reject and suspend' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class OrganizationStatusQueryDto {
  @ApiPropertyOptional({ enum: ORGANIZATION_STATUSES, default: 'pending_review' })
  @IsOptional()
  @IsIn(ORGANIZATION_STATUSES)
  status?: OrganizationStatus;
}

export class CreateIndependentLineDto implements CreateIndependentLineRequest {
  @ApiProperty({ enum: ['taxi_line', 'moto_line'] })
  @IsIn(['taxi_line', 'moto_line'])
  type!: 'taxi_line' | 'moto_line';

  @ApiProperty({ example: 'VTP Conductores Independientes – Mototaxis' })
  @IsString()
  @Length(2, 160)
  legalName!: string;

  @ApiPropertyOptional({ example: 'VTP Mototaxis' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tradeName?: string;

  @ApiProperty({ example: 'J-12345678-9' })
  @IsString()
  @MaxLength(20)
  rif!: string;
}

/** A new driver without e-mail, or a new code for one who already joined (ADR-061). */
export class CreateAccessCodeDto implements CreateAccessCodeRequest {
  @ApiProperty({ example: 'José' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Rodríguez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiPropertyOptional({ description: 'A driver who joined with a code and lost the phone' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

/** Staff create the account of an independent driver without e-mail (ADR-065). */
export class CreateIndependentAccessCodeDto implements CreateIndependentAccessCodeRequest {
  @ApiProperty({ example: 'José' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Rodríguez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiProperty({ enum: ON_DEMAND_MODES, description: 'car (taxi) or motorcycle (mototaxi)' })
  @IsIn(ON_DEMAND_MODES)
  mode!: OnDemandMode;

  @ApiProperty({ enum: IDENTITY_DOCUMENT_TYPES })
  @IsIn(IDENTITY_DOCUMENT_TYPES)
  documentType!: IdentityDocumentType;

  @ApiProperty({ example: '12345678' })
  @IsString()
  @Length(4, 20)
  documentNumber!: string;
}

export class UseAccessCodeDto implements UseAccessCodeRequest {
  @ApiProperty({ example: 'K7QM-4XP2' })
  @IsString()
  @Length(8, 20)
  code!: string;

  @ApiProperty({ enum: ['transport'] })
  @IsIn(['transport'])
  client!: 'transport';

  @ApiProperty({ enum: [true], description: 'Using the code accepts the Terms and Privacy Policy' })
  @Equals(true, { message: 'Accept the Terms and the Privacy Policy to continue' })
  acceptTerms!: true;
}

export class OrganizationDocumentKindParamDto {
  /** The route also carries it (checked by the access guard); listed so validation accepts it. */
  @IsUUID()
  organizationId!: string;

  @IsIn(ORGANIZATION_DOCUMENT_KINDS)
  kind!: OrganizationDocumentKind;
}

/** Multipart text field sent alongside the file. */
export class UploadOrganizationDocumentDto {
  @ApiPropertyOptional({
    example: '2028-12-31',
    description: 'Expiry date, if the document has one',
  })
  @IsOptional()
  @IsCalendarDate({ message: 'expiresOn must be YYYY-MM-DD' })
  expiresOn?: string;
}

export class ReviewOrganizationDocumentDto implements ReviewOrganizationDocumentRequest {
  @ApiProperty({ enum: ['accept', 'reject'] })
  @IsIn(['accept', 'reject'])
  decision!: 'accept' | 'reject';

  @ApiPropertyOptional({ description: 'Required when rejecting' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
