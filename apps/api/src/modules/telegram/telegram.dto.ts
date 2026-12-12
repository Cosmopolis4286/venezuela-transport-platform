import { ApiProperty } from '@nestjs/swagger';
import { PUSH_APPS, type CreateTelegramLinkRequest, type PushApp } from '@vtp/shared-types';
import { IsIn } from 'class-validator';

export class CreateTelegramLinkDto implements CreateTelegramLinkRequest {
  @ApiProperty({ enum: PUSH_APPS })
  @IsIn(PUSH_APPS)
  app!: PushApp;
}

export class TelegramAppQueryDto {
  @ApiProperty({ enum: PUSH_APPS })
  @IsIn(PUSH_APPS)
  app!: PushApp;
}
