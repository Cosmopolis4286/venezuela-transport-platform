import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SUPPORT_BODY_MAX,
  SUPPORT_CATEGORIES,
  SUPPORT_SUBJECT_MAX,
  type CreateSupportTicketRequest,
  type RateSupportTicketRequest,
  type ReplySupportTicketRequest,
  type SupportCategory,
} from '@vtp/shared-types';
import {
  IsIn,
  IsInt,
  IsUUID,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateSupportTicketDto implements CreateSupportTicketRequest {
  @ApiProperty({ enum: SUPPORT_CATEGORIES })
  @IsIn(SUPPORT_CATEGORIES)
  category!: SupportCategory;

  @ApiProperty({ example: 'No me llegó el boleto' })
  @IsString()
  @Length(3, SUPPORT_SUBJECT_MAX)
  subject!: string;

  @ApiProperty()
  @IsString()
  @Length(5, SUPPORT_BODY_MAX)
  body!: string;

  @ApiPropertyOptional({ example: 'VTP-7K3QXA' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bookingCode?: string;

  @ApiPropertyOptional({ description: 'Which of your companies, for the organization category' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class ReplySupportTicketDto implements ReplySupportTicketRequest {
  @ApiProperty()
  @IsString()
  @Length(1, SUPPORT_BODY_MAX)
  body!: string;
}

export class RateSupportTicketDto implements RateSupportTicketRequest {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
