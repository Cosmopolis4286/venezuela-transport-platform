import { ApiProperty } from '@nestjs/swagger';
import type { ApplyReferralCodeRequest, UpdateReferralSettingsRequest } from '@vtp/shared-types';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

export class ApplyReferralCodeDto implements ApplyReferralCodeRequest {
  @ApiProperty({ example: 'K7M2QXA' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  code!: string;
}

export class UpdateReferralSettingsDto implements UpdateReferralSettingsRequest {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
