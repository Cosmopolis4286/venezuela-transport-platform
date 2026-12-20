import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PUSH_APPS, type NotificationPreference, type PushApp } from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import {
  RegisterPushDeviceDto,
  SetNotificationPreferenceDto,
  UnregisterPushDeviceDto,
} from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

/** The apps register their Expo push token after sign-in and remove it on sign-out. */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller({ path: 'me/push-devices', version: '1' })
export class PushDevicesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  register(@CurrentAuth() auth: Authenticated, @Body() body: RegisterPushDeviceDto): Promise<void> {
    return this.notifications.register(auth.user.id, auth.session.id, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  unregister(
    @CurrentAuth() auth: Authenticated,
    @Body() body: UnregisterPushDeviceDto,
  ): Promise<void> {
    return this.notifications.unregister(auth.user.id, body.token);
  }
}

/** Which groups of notices a person wants, by channel (ADR-157). */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller({ path: 'me/notification-preferences', version: '1' })
export class NotificationPreferencesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentAuth() auth: Authenticated,
    @Query('app') app = 'passenger',
  ): Promise<NotificationPreference[]> {
    return this.notifications.preferences(
      auth.user.id,
      (PUSH_APPS as readonly string[]).includes(app) ? (app as PushApp) : 'passenger',
    );
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  set(
    @CurrentAuth() auth: Authenticated,
    @Body() body: SetNotificationPreferenceDto,
  ): Promise<void> {
    return this.notifications.setPreference(auth.user.id, body);
  }
}
