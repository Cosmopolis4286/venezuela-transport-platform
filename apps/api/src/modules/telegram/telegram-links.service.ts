import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  TELEGRAM_LINK_MINUTES,
  type Locale,
  type PushApp,
  type TelegramLink,
  type TelegramStatus,
} from '@vtp/shared-types';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { telegramChats, telegramLinkCodes, type TelegramChatRow } from './telegram.schema.js';

const hash = (code: string) => createHash('sha256').update(code).digest('hex');

/** Connecting a Telegram chat to an account (ADR-084): one-time codes, the chat rows, unlinking. */
@Injectable()
export class TelegramLinksService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
  ) {}

  get enabled(): boolean {
    return this.config.get('TELEGRAM_DELIVERY') !== 'disabled';
  }

  async status(userId: string, app: PushApp): Promise<TelegramStatus> {
    const [chat] = await this.database.db
      .select({ username: telegramChats.username })
      .from(telegramChats)
      .where(and(eq(telegramChats.userId, userId), eq(telegramChats.app, app)));
    return { enabled: this.enabled, linked: Boolean(chat), username: chat?.username ?? null };
  }

  /** A fresh link; the previous unused ones of this person stop working. */
  async createLink(userId: string, app: PushApp, now = new Date()): Promise<TelegramLink> {
    const code = randomBytes(18).toString('base64url');
    const expiresAt = new Date(now.getTime() + TELEGRAM_LINK_MINUTES * 60_000);
    await this.database.db.transaction(async (tx) => {
      await tx
        .delete(telegramLinkCodes)
        .where(
          and(
            eq(telegramLinkCodes.userId, userId),
            eq(telegramLinkCodes.app, app),
            or(isNull(telegramLinkCodes.usedAt), lt(telegramLinkCodes.expiresAt, now)),
          ),
        );
      await tx.insert(telegramLinkCodes).values({ codeHash: hash(code), userId, app, expiresAt });
    });
    const bot = this.config.get('TELEGRAM_BOT_USERNAME') || 'vtp_dev_bot';
    return { url: `https://t.me/${bot}?start=${code}`, expiresAt: expiresAt.toISOString() };
  }

  async unlink(userId: string, app: PushApp): Promise<void> {
    await this.database.db
      .delete(telegramChats)
      .where(and(eq(telegramChats.userId, userId), eq(telegramChats.app, app)));
  }

  /**
   * Uses a code from the bot's /start: connects the chat to the account that made it. The chat
   * and the account each keep one connection per app, so an older one is replaced.
   */
  async consume(
    code: string,
    chat: { chatId: string; username: string | null; locale: Locale },
    now = new Date(),
  ): Promise<{ userId: string; app: PushApp } | null> {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) return null;
    return this.database.db.transaction(async (tx) => {
      const [used] = await tx
        .update(telegramLinkCodes)
        .set({ usedAt: now })
        .where(
          and(
            eq(telegramLinkCodes.codeHash, hash(code)),
            isNull(telegramLinkCodes.usedAt),
            sql`${telegramLinkCodes.expiresAt} > ${now}`,
          ),
        )
        .returning({ userId: telegramLinkCodes.userId, app: telegramLinkCodes.app });
      if (!used) return null;
      await tx
        .delete(telegramChats)
        .where(
          and(
            eq(telegramChats.app, used.app),
            or(eq(telegramChats.userId, used.userId), eq(telegramChats.chatId, chat.chatId)),
          ),
        );
      await tx.insert(telegramChats).values({ ...chat, userId: used.userId, app: used.app });
      return used;
    });
  }

  async chatOf(chatId: string, app?: PushApp): Promise<TelegramChatRow[]> {
    return this.database.db
      .select()
      .from(telegramChats)
      .where(and(eq(telegramChats.chatId, chatId), app ? eq(telegramChats.app, app) : undefined));
  }

  async chatsOf(userIds: string[], app: PushApp): Promise<TelegramChatRow[]> {
    if (!userIds.length) return [];
    return this.database.db
      .select()
      .from(telegramChats)
      .where(and(inArray(telegramChats.userId, userIds), eq(telegramChats.app, app)));
  }

  /** The person blocked the bot: forget the chat. */
  async forget(chatRowId: string): Promise<void> {
    await this.database.db.delete(telegramChats).where(eq(telegramChats.id, chatRowId));
  }

  /** Codes nobody used are not kept (retention). */
  async purgeExpired(now = new Date()): Promise<number> {
    const rows = await this.database.db
      .delete(telegramLinkCodes)
      .where(lt(telegramLinkCodes.expiresAt, new Date(now.getTime() - 24 * 3_600_000)))
      .returning({ id: telegramLinkCodes.id });
    return rows.length;
  }
}
