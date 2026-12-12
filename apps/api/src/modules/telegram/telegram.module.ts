import { Module } from '@nestjs/common';
import { TaxiModule } from '../taxi/taxi.module.js';
import { TelegramBot } from './telegram-bot.js';
import { TelegramWebhookController } from './telegram.controller.js';
import { TelegramService } from './telegram.service.js';

/** The Telegram bot: connected chats ask for rides, drivers take them (ADR-084). */
@Module({
  imports: [TaxiModule],
  controllers: [TelegramWebhookController],
  providers: [TelegramBot, TelegramService],
})
export class TelegramModule {}
