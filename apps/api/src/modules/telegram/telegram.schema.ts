import {
  bigint,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { LOCALES, PUSH_APPS } from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';

export const telegramApp = pgEnum('telegram_app', PUSH_APPS);
export const telegramLocale = pgEnum('telegram_locale', LOCALES);

/** Where a chat is in the taxi/moto request (ADR-086). */
export const TELEGRAM_CHAT_STATES = [
  'menu',
  'taxi_address',
  'taxi_passengers',
  'driver_price',
  'bus_from',
  'bus_to',
  'bus_name',
  'bus_document',
] as const;
export type TelegramChatState = (typeof TELEGRAM_CHAT_STATES)[number];
export const telegramChatState = pgEnum('telegram_chat_state', TELEGRAM_CHAT_STATES);

/** What the person is asking for while they go through the taxi steps. */
export interface TelegramDraft {
  mode?: 'car' | 'motorcycle';
  fromStopId?: string;
  toStopId?: string;
  address?: string;
  passengers?: number;
  /** `driver_price`: the terminal ride being taken and with which line and vehicle. */
  rideId?: string;
  organizationId?: string;
  vehicleId?: string;
  /** Bus booking: the stops, day, departure and the people who travel. */
  busFromStopId?: string;
  busToStopId?: string;
  busDate?: string;
  scheduleId?: string;
  busServiceDate?: string;
  seats?: number;
  travellers?: {
    firstName: string;
    lastName: string;
    documentType: 'V' | 'E' | 'P';
    documentNumber: string;
  }[];
  /** `bus_document`: the name already typed for the traveller being asked. */
  pendingName?: { firstName: string; lastName: string };
}

/**
 * A Telegram chat connected to an account, for one app. Telegram lets bots write to a chat that
 * started the bot at any time, so unlike WhatsApp there is no message window.
 */
export const telegramChats = pgTable(
  'telegram_chats',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Telegram's chat id (a number up to 52 bits, kept as text). */
    chatId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    app: telegramApp().notNull(),
    username: text(),
    /** Language of the notices, from the account's last device or Telegram's language code. */
    locale: telegramLocale().notNull().default('es'),
    state: telegramChatState().notNull().default('menu'),
    draft: jsonb().$type<TelegramDraft>().notNull().default({}),
    /** Telegram resends updates it did not get an answer for: ignore the ones already handled. */
    lastUpdateId: bigint({ mode: 'number' }).notNull().default(0),
    ...timestamps,
  },
  (t) => [
    // One chat per account and app, and a Telegram chat belongs to one account at a time.
    uniqueIndex('telegram_chats_user_app_key').on(t.userId, t.app),
    uniqueIndex('telegram_chats_chat_app_key').on(t.chatId, t.app),
    index('telegram_chats_chat_idx').on(t.chatId),
  ],
);

/** One-time codes behind the `t.me/<bot>?start=<code>` links. Only the hash is stored. */
export const telegramLinkCodes = pgTable(
  'telegram_link_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    codeHash: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    app: telegramApp().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('telegram_link_codes_hash_key').on(t.codeHash),
    index('telegram_link_codes_expiry_idx').on(t.expiresAt),
  ],
);

export type TelegramChatRow = typeof telegramChats.$inferSelect;
