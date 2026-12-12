import { Logger } from '@nestjs/common';

/** A tappable button under a message: `data` comes back as a callback, `url` opens a page. */
export interface TelegramButton {
  text: string;
  data?: string;
  url?: string;
}

/** A message the platform writes on Telegram: plain text (no markup, nothing to escape) and rows of buttons. */
export interface OutgoingTelegram {
  text: string;
  buttons?: TelegramButton[][];
}

/** Telegram says the chat is gone: the person blocked the bot or deleted the chat. */
export class TelegramChatGoneError extends Error {}

export interface TelegramSender {
  send(chatId: string, message: OutgoingTelegram): Promise<void>;
  /** Stops the spinner on a tapped button, optionally with a short toast. */
  answerCallback(callbackId: string, text?: string): Promise<void>;
}

export const TELEGRAM_SENDER = Symbol('TELEGRAM_SENDER');

/** Telegram's limits: 4096 characters per message, 64 bytes of callback data. */
const TEXT_MAX = 4096;

export function telegramPayload(
  chatId: string,
  message: OutgoingTelegram,
): Record<string, unknown> {
  const rows = (message.buttons ?? [])
    .map((row) =>
      row
        .filter((b) => b.url || b.data)
        .map((b) =>
          b.url
            ? { text: b.text, url: b.url }
            : { text: b.text, callback_data: b.data!.slice(0, 64) },
        ),
    )
    .filter((row) => row.length);
  return {
    chat_id: chatId,
    text: message.text.slice(0, TEXT_MAX),
    link_preview_options: { is_disabled: true },
    ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
  };
}

/** The message as plain text, for the console and the logs. */
export function telegramAsText(message: OutgoingTelegram): string {
  const options = (message.buttons ?? []).flat().map((b) => `[${b.text}]`);
  return options.length ? `${message.text}\n${options.join(' ')}` : message.text;
}

/** The Telegram Bot API (api.telegram.org). */
export class CloudTelegramSender implements TelegramSender {
  constructor(private readonly token: string) {}

  private async call(method: string, body: Record<string, unknown>): Promise<void> {
    const response = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return;
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    if (response.status === 403 || (response.status === 400 && /chat not found/i.test(detail))) {
      throw new TelegramChatGoneError(detail);
    }
    // Telegram's error text, never the token.
    throw new Error(`Telegram Bot API answered ${response.status}: ${detail}`);
  }

  send(chatId: string, message: OutgoingTelegram): Promise<void> {
    return this.call('sendMessage', telegramPayload(chatId, message));
  }

  answerCallback(callbackId: string, text?: string): Promise<void> {
    return this.call('answerCallbackQuery', {
      callback_query_id: callbackId,
      ...(text ? { text: text.slice(0, 200) } : {}),
    });
  }
}

/** Development and tests: prints the message and keeps it in memory. */
export class ConsoleTelegramSender implements TelegramSender {
  private readonly logger = new Logger('TelegramConsole');
  readonly sent: { chatId: string; message: OutgoingTelegram }[] = [];
  readonly answered: { callbackId: string; text?: string }[] = [];

  async send(chatId: string, message: OutgoingTelegram): Promise<void> {
    this.sent.push({ chatId, message });
    this.logger.warn(`[DEV ONLY] Telegram to ${chatId}:\n${telegramAsText(message)}`);
  }

  async answerCallback(callbackId: string, text?: string): Promise<void> {
    this.answered.push({ callbackId, text });
  }
}
