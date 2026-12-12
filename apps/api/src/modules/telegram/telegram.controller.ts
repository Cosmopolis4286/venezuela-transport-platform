import { Body, Controller, Headers, HttpCode, HttpStatus, Logger, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ApiException } from '../../common/errors/api.exception.js';
import { Public } from '../identity/auth.decorators.js';
import { TelegramService } from './telegram.service.js';

/** Telegram calls this for every message and tap (`setWebhook` with a secret token). */
@ApiExcludeController()
@Controller({ path: 'telegram/webhook', version: '1' })
export class TelegramWebhookController {
  private readonly logger = new Logger(TelegramWebhookController.name);

  constructor(private readonly telegram: TelegramService) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Body() body: unknown,
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
  ): Promise<{ ok: true }> {
    if (!this.telegram.enabled) return { ok: true };
    if (!this.telegram.secretOk(secret)) {
      throw new ApiException('FORBIDDEN', 'Invalid secret', HttpStatus.FORBIDDEN);
    }
    try {
      await this.telegram.receive(body);
    } catch (error) {
      // Answer 200 anyway: Telegram would retry the same update again and again.
      this.logger.error(`Telegram webhook failed: ${(error as Error).message}`);
    }
    return { ok: true };
  }
}
