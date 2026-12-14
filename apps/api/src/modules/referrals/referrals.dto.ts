import { ApiProperty } from '@nestjs/swagger';
import type { ApplyReferralCodeRequest } from '@vtp/shared-types';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ApplyReferralCodeDto implements ApplyReferralCodeRequest {
  @ApiProperty({ example: 'K7M2QXA' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  code!: string;
}
