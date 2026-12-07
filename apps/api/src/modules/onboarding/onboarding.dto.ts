import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  APPLICATION_STATUSES,
  DOCUMENT_EXCEPTION_CEILING_DAYS,
  DOCUMENT_EXCEPTION_REASON_MAX,
  DOCUMENT_KINDS,
  EXCEPTIONABLE_DOCUMENT_KINDS,
  IDENTITY_DOCUMENT_TYPES,
  ON_DEMAND_MODES,
  type ApplicationInput,
  type ApplicationStatus,
  type DocumentExceptionRule,
  type DocumentKind,
  type ExceptionableDocumentKind,
  type GrantDocumentExceptionRequest,
  type SetDocumentExceptionRulesRequest,
  type IdentityDocumentType,
  type OnDemandMode,
  type ReviewApplicationRequest,
  type ReviewDocumentRenewalRequest,
  type Vehicle,
  type ReviewDriverPhotoRequest,
} from '@vtp/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate } from '../../common/validators/is-calendar-date.js';

export class VehicleDto implements Vehicle {
  @ApiProperty({ example: 'AB123CD' })
  @IsString()
  @Length(5, 10)
  plate!: string;

  @ApiProperty({ example: 'Toyota' })
  @IsString()
  @Length(1, 40)
  make!: string;

  @ApiProperty({ example: 'Corolla' })
  @IsString()
  @Length(1, 40)
  model!: string;

  @ApiProperty({ example: 2015 })
  @IsInt()
  @Min(1970)
  @Max(new Date().getFullYear() + 1)
  year!: number;

  @ApiProperty({ example: 'Blanco' })
  @IsString()
  @Length(1, 30)
  color!: string;
}

/** An independent driver's application (ADR-039): their vehicle type and their own vehicle. */
export class ApplicationDto implements ApplicationInput {
  @ApiProperty({ enum: ON_DEMAND_MODES, description: 'car (taxi) or motorcycle (mototaxi)' })
  @IsIn(ON_DEMAND_MODES)
  mode!: OnDemandMode;

  @ApiProperty({ example: 'José' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Rodríguez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiProperty({
    enum: IDENTITY_DOCUMENT_TYPES,
    description: 'V venezolano, E extranjero, P pasaporte',
  })
  @IsIn(IDENTITY_DOCUMENT_TYPES)
  documentType!: IdentityDocumentType;

  @ApiProperty({ example: '12345678' })
  @IsString()
  @MaxLength(20)
  documentNumber!: string;

  @ApiProperty({ example: '1990-04-21' })
  @IsCalendarDate({ message: 'birthDate must be YYYY-MM-DD' })
  birthDate!: string;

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

  @ApiProperty({ type: VehicleDto })
  @ValidateNested()
  @Type(() => VehicleDto)
  vehicle!: VehicleDto;
}

export class UpdateApplicationDto extends PartialType(ApplicationDto) {}

export class DocumentKindParamDto {
  @IsIn(DOCUMENT_KINDS)
  kind!: DocumentKind;
}

/** Multipart text fields sent alongside the file. */
export class UploadDocumentDto {
  @ApiPropertyOptional({
    example: '2028-12-31',
    description: 'Expiry date, if the document has one',
  })
  @IsOptional()
  @IsCalendarDate({ message: 'expiresOn must be YYYY-MM-DD' })
  expiresOn?: string;
}

class DocumentVerdictDto {
  @IsUUID()
  documentId!: string;

  @IsIn(['accepted', 'rejected'])
  status!: 'accepted' | 'rejected';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ReviewApplicationDto implements ReviewApplicationRequest {
  @ApiProperty({ enum: ['approve', 'reject', 'request_changes'] })
  @IsIn(['approve', 'reject', 'request_changes'])
  decision!: 'approve' | 'reject' | 'request_changes';

  @ApiPropertyOptional({ description: 'Required unless approving; shown to the applicant' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ type: [DocumentVerdictDto] })
  @IsOptional()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => DocumentVerdictDto)
  documents?: DocumentVerdictDto[];
}

export class ApplicationStatusQueryDto {
  @ApiPropertyOptional({ enum: APPLICATION_STATUSES, default: 'submitted' })
  @IsOptional()
  @IsIn(APPLICATION_STATUSES)
  status?: ApplicationStatus;
}

export class ReviewDocumentRenewalDto implements ReviewDocumentRenewalRequest {
  @ApiProperty({ enum: ['accept', 'reject'] })
  @IsIn(['accept', 'reject'])
  decision!: 'accept' | 'reject';

  @ApiPropertyOptional({ description: 'Required to reject; shown to the driver' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ReviewDriverPhotoDto implements ReviewDriverPhotoRequest {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision!: 'approve' | 'reject';

  @ApiPropertyOptional({ description: 'Required to reject; shown to the driver' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class DocumentExceptionRuleDto implements DocumentExceptionRule {
  @ApiProperty({ enum: EXCEPTIONABLE_DOCUMENT_KINDS })
  @IsIn([...EXCEPTIONABLE_DOCUMENT_KINDS])
  kind!: ExceptionableDocumentKind;

  @ApiProperty({ minimum: 1, maximum: DOCUMENT_EXCEPTION_CEILING_DAYS })
  @IsInt()
  @Min(1)
  @Max(DOCUMENT_EXCEPTION_CEILING_DAYS)
  maxDays!: number;
}

export class SetDocumentExceptionRulesDto implements SetDocumentExceptionRulesRequest {
  @ApiProperty({ type: [DocumentExceptionRuleDto] })
  @ArrayMaxSize(EXCEPTIONABLE_DOCUMENT_KINDS.length)
  @ValidateNested({ each: true })
  @Type(() => DocumentExceptionRuleDto)
  rules!: DocumentExceptionRuleDto[];
}

export class GrantDocumentExceptionDto implements GrantDocumentExceptionRequest {
  @ApiProperty({ enum: EXCEPTIONABLE_DOCUMENT_KINDS })
  @IsIn([...EXCEPTIONABLE_DOCUMENT_KINDS])
  kind!: ExceptionableDocumentKind;

  @ApiProperty({ minimum: 1, maximum: DOCUMENT_EXCEPTION_CEILING_DAYS })
  @IsInt()
  @Min(1)
  @Max(DOCUMENT_EXCEPTION_CEILING_DAYS)
  days!: number;

  @ApiProperty({ description: "Why, in the reviewer's words; kept in the audit log" })
  @IsString()
  @MaxLength(DOCUMENT_EXCEPTION_REASON_MAX)
  reason!: string;
}
