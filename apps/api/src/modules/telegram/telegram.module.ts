import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module.js';
import { NetworkModule } from '../network/network.module.js';
import { TaxiModule } from '../taxi/taxi.module.js';
import { TelegramBot } from './telegram-bot.js';
import { TelegramBusFlow } from './telegram-bus.js';
import { TelegramWebhookController } from './telegram.controller.js';
import { TelegramService } from './telegram.service.js';

/** The Telegram bot: connected chats ask for rides, drivers take them (ADR-086). */
@Module({
  imports: [BookingsModule, NetworkModule, TaxiModule],
  controllers: [TelegramWebhookController],
  providers: [TelegramBot, TelegramBusFlow, TelegramService],
})
export class TelegramModule {}
