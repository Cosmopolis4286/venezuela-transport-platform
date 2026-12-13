/** One thing a person did in a private chat with the bot, from Telegram's update. */
export interface TelegramInbound {
  updateId: number;
  chatId: string;
  text: string;
  /** A tapped button's data, with the id to answer it. */
  callback?: { id: string; data: string };
  location?: { latitude: number; longitude: number };
  username: string | null;
  firstName: string | null;
  languageCode: string | null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** What the bot can use from an update: texts, locations and button taps in private chats. */
export function parseUpdate(update: unknown): TelegramInbound | null {
  if (!isObject(update) || !Number.isSafeInteger(update.update_id)) return null;
  const updateId = update.update_id as number;
  const callback = isObject(update.callback_query) ? update.callback_query : null;
  const message = callback
    ? isObject(callback.message)
      ? callback.message
      : null
    : isObject(update.message)
      ? update.message
      : null;
  if (!message || !isObject(message.chat) || message.chat.type !== 'private') return null;
  if (typeof message.chat.id !== 'number') return null;
  const from = callback ? callback.from : message.from;
  if (isObject(from) && from.is_bot === true) return null;
  const username = isObject(from) && typeof from.username === 'string' ? from.username : null;
  const firstName =
    isObject(from) && typeof from.first_name === 'string' ? from.first_name.slice(0, 60) : null;
  const languageCode =
    isObject(from) && typeof from.language_code === 'string' ? from.language_code : null;
  const base = { updateId, chatId: String(message.chat.id), username, firstName, languageCode };
  if (callback) {
    if (typeof callback.id !== 'string' || typeof callback.data !== 'string') return null;
    return { ...base, text: '', callback: { id: callback.id, data: callback.data.slice(0, 64) } };
  }
  const location = isObject(message.location) ? message.location : null;
  return {
    ...base,
    text: typeof message.text === 'string' ? message.text.slice(0, 1000) : '',
    location:
      location && typeof location.latitude === 'number' && typeof location.longitude === 'number'
        ? { latitude: location.latitude, longitude: location.longitude }
        : undefined,
  };
}

/** Telegram's language code → the apps' languages (Spanish when unknown). */
export function localeOfTelegram(code: string | null) {
  const lower = (code ?? '').toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR' as const;
  if (lower.startsWith('en')) return 'en' as const;
  return 'es' as const;
}
