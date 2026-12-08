import { ApiProperty } from '@nestjs/swagger';
import { BLOCK_REASON_MAX, BLOCK_REASON_MIN, type BlockAccountRequest } from '@vtp/shared-types';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class BlockAccountDto implements BlockAccountRequest {
  @ApiProperty({ minLength: BLOCK_REASON_MIN, maxLength: BLOCK_REASON_MAX })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(BLOCK_REASON_MIN)
  @MaxLength(BLOCK_REASON_MAX)
  reason!: string;
}
