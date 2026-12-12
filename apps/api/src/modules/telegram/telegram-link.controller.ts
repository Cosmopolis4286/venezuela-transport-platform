import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { TelegramLink, TelegramStatus } from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { CurrentAuth } from '../identity/auth.decorators.js';
import type { Authenticated } from '../identity/sessions.service.js';
import { TelegramLinksService } from './telegram-links.service.js';
import { CreateTelegramLinkDto, TelegramAppQueryDto } from './telegram.dto.js';

/** The apps connect and disconnect the caller's Telegram (ADR-086). */
@ApiTags('telegram')
@ApiBearerAuth()
@Controller({ path: 'me/telegram', version: '1' })
export class TelegramLinkController {
  constructor(private readonly links: TelegramLinksService) {}

  @Get()
  status(
    @CurrentAuth() auth: Authenticated,
    @Query() query: TelegramAppQueryDto,
  ): Promise<TelegramStatus> {
    return this.links.status(auth.user.id, query.app);
  }

  @Post('link')
  link(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateTelegramLinkDto,
  ): Promise<TelegramLink> {
    if (!this.links.enabled) {
      throw ApiException.conflict('Telegram is not available yet', 'TELEGRAM_DISABLED');
    }
    return this.links.createLink(auth.user.id, body.app);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  unlink(@CurrentAuth() auth: Authenticated, @Query() query: TelegramAppQueryDto): Promise<void> {
    return this.links.unlink(auth.user.id, query.app);
  }
}
