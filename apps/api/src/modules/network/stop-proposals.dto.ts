import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  STOP_PROPOSAL_NOTE_MAX,
  type ApproveStopProposalInput,
  type MergeStopProposalInput,
  type RejectStopProposalInput,
  type StopProposalInput,
} from '@vtp/shared-types';
import {
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

export class StopProposalDto implements StopProposalInput {
  @ApiProperty({ example: 'El Palmar' })
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ example: 'El Palmar' })
  @IsString()
  @Length(2, 80)
  city!: string;

  @ApiProperty({ example: 'Bolívar' })
  @IsString()
  @Length(2, 60)
  state!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @ApiProperty({ example: 8.0185 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: -61.8908 })
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(STOP_PROPOSAL_NOTE_MAX)
  note?: string | null;
}

export class ApproveStopProposalDto implements ApproveStopProposalInput {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 80)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 60)
  state?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  zoneId?: string | null;
}

export class MergeStopProposalDto implements MergeStopProposalInput {
  @ApiProperty()
  @IsUUID()
  stopId!: string;
}

export class RejectStopProposalDto implements RejectStopProposalInput {
  @ApiProperty({ maxLength: 300 })
  @IsString()
  @Length(3, 300)
  reason!: string;
}
