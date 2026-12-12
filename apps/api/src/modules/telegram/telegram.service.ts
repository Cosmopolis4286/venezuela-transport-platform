import { timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, lt } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { TelegramBot, type TelegramTurn } from './telegram-bot.js';
import { localeOfTelegram, parseUpdate, type TelegramInbound } from './telegram-inbound.js';
import { TelegramLinksService } from './telegram-links.service.js';
import {
  TELEGRAM_SENDER,
  TelegramChatGoneError,
  type OutgoingTelegram,
  type TelegramSender,
} from './telegram-sender.js';
import { telegramChats, type TelegramChatRow } from './telegram.schema.js';

const NOT_CONNECTED =
  'Esta conversación todavía no está conectada a una cuenta. Abre la app de VTP, entra a tu perfil, toca "Conectar Telegram" y vuelve aquí con ese enlace.';

/**
 * Telegram's webhook (ADR-086): checks the secret, ignores updates it already handled, connects
 * chats with `/start <code>` and hands everything else to the bot.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly database: DatabaseService,
    private readonly links: TelegramLinksService,
    private readonly bot: TelegramBot,
    @Inject(TELEGRAM_SENDER) private readonly sender: TelegramSender,
  ) {}

  get enabled(): boolean {
    return this.links.enabled;
  }

  /** `X-Telegram-Bot-Api-Secret-Token` must be the secret we gave Telegram when setting the webhook. */
  secretOk(header: string | undefined): boolean {
    const secret = this.config.get('TELEGRAM_WEBHOOK_SECRET');
    if (!secret || !header) return false;
    const a = Buffer.from(header);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async receive(update: unknown): Promise<void> {
    if (!this.enabled) return;
    const inbound = parseUpdate(update);
    if (!inbound) return;
    try {
      await this.handle(inbound);
    } finally {
      // Stop the spinner of a tapped button whatever happened.
      if (inbound.callback) {
        await this.sender.answerCallback(inbound.callback.id).catch(() => undefined);
      }
    }
  }

  private async handle(inbound: TelegramInbound): Promise<void> {
    const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/i.exec(inbound.text.trim());
    if (start?.[1]) return this.connect(inbound, start[1]);

    const chats = await this.links.chatOf(inbound.chatId);
    if (!chats.length) {
      await this.reply(inbound.chatId, { text: NOT_CONNECTED });
      return;
    }
    // Telegram resends what it did not get a 200 for: do each update once.
    const fresh = chats.filter((c) => c.lastUpdateId < inbound.updateId);
    if (!fresh.length) return;
    await this.database.db
      .update(telegramChats)
      .set({ lastUpdateId: inbound.updateId })
      .where(
        and(
          eq(telegramChats.chatId, inbound.chatId),
          lt(telegramChats.lastUpdateId, inbound.updateId),
        ),
      );

    if (inbound.callback?.data === 'x:unlink') {
      for (const chat of chats) await this.links.forget(chat.id);
      await this.reply(inbound.chatId, {
        text: 'Telegram desconectado. Ya no recibirás avisos aquí. Puedes volver a conectarlo desde la app.',
      });
      return;
    }
    const turn = await this.bot.handle(chats, inbound);
    await this.apply(chats, turn);
    for (const message of turn.replies) await this.reply(inbound.chatId, message);
  }

  private async connect(inbound: TelegramInbound, code: string): Promise<void> {
    const linked = await this.links.consume(code, {
      chatId: inbound.chatId,
      username: inbound.username,
      locale: localeOfTelegram(inbound.languageCode),
    });
    if (!linked) {
      await this.reply(inbound.chatId, {
        text: 'Ese enlace ya no sirve (se usó o venció). Genera uno nuevo en la app: perfil → "Conectar Telegram".',
      });
      return;
    }
    const chats = await this.links.chatOf(inbound.chatId);
    const turn = this.bot.menu(
      chats,
      '✅ ¡Listo! Telegram quedó conectado a tu cuenta. Aquí recibirás tus avisos.',
    );
    for (const message of turn.replies) await this.reply(inbound.chatId, message);
  }

  /** Saves where the passenger's request is. */
  private async apply(chats: TelegramChatRow[], turn: TelegramTurn): Promise<void> {
    const passenger = chats.find((c) => c.app === 'passenger');
    if (!passenger) return;
    await this.database.db
      .update(telegramChats)
      .set({ state: turn.state, draft: turn.draft })
      .where(eq(telegramChats.id, passenger.id));
  }

  private async reply(chatId: string, message: OutgoingTelegram): Promise<void> {
    try {
      await this.sender.send(chatId, message);
    } catch (error) {
      if (error instanceof TelegramChatGoneError) {
        for (const chat of await this.links.chatOf(chatId)) await this.links.forget(chat.id);
        return;
      }
      this.logger.error(`Telegram message to a chat failed: ${(error as Error).message}`);
    }
  }
}
