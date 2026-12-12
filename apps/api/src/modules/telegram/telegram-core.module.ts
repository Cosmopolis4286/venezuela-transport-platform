import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import {
  CloudTelegramSender,
  ConsoleTelegramSender,
  TELEGRAM_SENDER,
  type TelegramSender,
} from './telegram-sender.js';
import { TelegramLinksService } from './telegram-links.service.js';
import { TelegramLinkController } from './telegram-link.controller.js';

/**
 * What the notifications need from Telegram (ADR-086): the sender and the connected chats. Global,
 * like `NotificationsModule`; the bot itself is in `TelegramModule`.
 */
@Global()
@Module({
  controllers: [TelegramLinkController],
  providers: [
    TelegramLinksService,
    {
      provide: TELEGRAM_SENDER,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): TelegramSender =>
        config.get('TELEGRAM_DELIVERY') === 'cloud'
          ? new CloudTelegramSender(config.get('TELEGRAM_BOT_TOKEN'))
          : new ConsoleTelegramSender(),
    },
  ],
  exports: [TelegramLinksService, TELEGRAM_SENDER],
})
export class TelegramCoreModule {}
