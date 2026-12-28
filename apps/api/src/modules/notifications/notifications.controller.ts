import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PUSH_APPS,
  type DeliveryOverview,
  type InboxResponse,
  type NotificationPreference,
  type PushApp,
  type QuietHoursResponse,
} from '@vtp/shared-types';
import { CurrentAuth } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated } from '../identity/sessions.service.js';
import {
  MarkNoticesReadDto,
  RegisterPushDeviceDto,
  SetQuietHoursDto,
  SetNotificationPreferenceDto,
  UnregisterPushDeviceDto,
} from './notifications.dto.js';
import { DeliveryService } from './delivery.service.js';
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

/** Which groups of notices a person wants, by channel (ADR-158). */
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

/** The in-app inbox behind the bell of the web panels: the caller's own notices only. */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller({ path: 'me/notices', version: '1' })
export class InboxController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentAuth() auth: Authenticated,
    @Query('app') app?: string,
    @Query('limit') limit?: string,
    @Query('group') group?: string,
    @Query('unread') unread?: string,
  ): Promise<InboxResponse> {
    const parsed = Number.parseInt(limit ?? '', 10);
    return this.notifications.inbox(
      auth.user.id,
      Number.isFinite(parsed) ? parsed : 30,
      app && (PUSH_APPS as readonly string[]).includes(app) ? (app as PushApp) : undefined,
      group === '1',
      unread === '1',
    );
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  readAll(@CurrentAuth() auth: Authenticated, @Body() body?: MarkNoticesReadDto): Promise<void> {
    // With `ids` only those (a folded entry stands for several); without, all of them.
    return this.notifications.markRead(auth.user.id, body?.ids);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  readOne(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.notifications.markRead(auth.user.id, [id]);
  }
}

/** The window of the day when the phone gets notices without sound (ADR-212). */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller({ path: 'me/quiet-hours', version: '1' })
export class QuietHoursController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  get(@CurrentAuth() auth: Authenticated): Promise<QuietHoursResponse> {
    return this.notifications.quietHours(auth.user.id);
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  set(@CurrentAuth() auth: Authenticated, @Body() body: SetQuietHoursDto): Promise<void> {
    return this.notifications.setQuietHours(auth.user.id, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  clear(@CurrentAuth() auth: Authenticated): Promise<void> {
    return this.notifications.clearQuietHours(auth.user.id);
  }
}

/** Support sees what happened to the notices of a person: sent, failed, waiting to retry (ADR-216). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('accounts.block')
@Controller({ path: 'admin/notification-delivery', version: '1' })
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  overview(
    @Query('status') status?: string,
    @Query('channel') channel?: string,
    @Query('kind') kind?: string,
    @Query('userId') userId?: string,
    @Query('limit') limit?: string,
  ): Promise<DeliveryOverview> {
    const parsed = Number.parseInt(limit ?? '', 10);
    return this.delivery.overview({
      status,
      channel,
      kind,
      userId,
      limit: Number.isFinite(parsed) ? parsed : undefined,
    });
  }

  /** Retries a notice that gave up. 404 when it is not waiting any more. */
  @Post(':id/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  async retry(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    if (!(await this.delivery.retry(id))) throw new NotFoundException();
  }
}
