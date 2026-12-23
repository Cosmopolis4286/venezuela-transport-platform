import { ApiProperty } from '@nestjs/swagger';
import {
  EXPO_PUSH_TOKEN_PATTERN,
  LOCALES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  PUSH_APPS,
  PUSH_PLATFORMS,
  type Locale,
  type NotificationCategory,
  type NotificationChannelChoice,
  type PushApp,
  type PushPlatform,
  type QuietHours,
  type RegisterPushDeviceRequest,
  type SetNotificationPreferenceRequest,
  type UnregisterPushDeviceRequest,
} from '@vtp/shared-types';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const tokenMessage = { message: 'token must be an Expo push token' };

export class RegisterPushDeviceDto implements RegisterPushDeviceRequest {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @MaxLength(200)
  @Matches(EXPO_PUSH_TOKEN_PATTERN, tokenMessage)
  token!: string;

  @ApiProperty({ enum: PUSH_APPS })
  @IsIn(PUSH_APPS)
  app!: PushApp;

  @ApiProperty({ enum: PUSH_PLATFORMS })
  @IsIn(PUSH_PLATFORMS)
  platform!: PushPlatform;

  @ApiProperty({ enum: LOCALES })
  @IsIn(LOCALES)
  locale!: Locale;
}

export class UnregisterPushDeviceDto implements UnregisterPushDeviceRequest {
  @ApiProperty()
  @MaxLength(200)
  @Matches(EXPO_PUSH_TOKEN_PATTERN, tokenMessage)
  token!: string;
}

export class SetNotificationPreferenceDto implements SetNotificationPreferenceRequest {
  @ApiProperty({ enum: NOTIFICATION_CATEGORIES })
  @IsIn(NOTIFICATION_CATEGORIES)
  category!: NotificationCategory;

  @ApiProperty({ enum: NOTIFICATION_CHANNELS })
  @IsIn(NOTIFICATION_CHANNELS)
  channel!: NotificationChannelChoice;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class SetQuietHoursDto implements QuietHours {
  @ApiProperty({ minimum: 0, maximum: 1439 })
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute!: number;

  @ApiProperty({ minimum: 0, maximum: 1439 })
  @IsInt()
  @Min(0)
  @Max(1439)
  endMinute!: number;
}

export class MarkNoticesReadDto {
  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  ids?: string[];
}
