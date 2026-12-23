import { Logger } from '@nestjs/common';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Lets the app open the right screen, e.g. `{ bookingId }`. */
  data?: Record<string, string>;
  /** Quiet hours: shown in the tray without sound. */
  silent?: boolean;
}

/** Sends push notifications; returns the tokens the service says are no longer valid. */
export interface PushSender {
  readonly enabled: boolean;
  send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }>;
}

export const PUSH_SENDER = Symbol('PUSH_SENDER');

/** DEVELOPMENT ONLY: writes the notification to the log. Refused in production. */
export class ConsolePushSender implements PushSender {
  readonly enabled = true;
  private readonly logger = new Logger('PushConsole');

  async send(messages: PushMessage[]) {
    for (const m of messages)
      this.logger.warn(`[DEV ONLY] push to ${m.to}: ${m.title} — ${m.body}`);
    return { invalidTokens: [] };
  }
}

const EXPO_TIMEOUT_MS = 15_000;
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/** The Expo push service: one HTTPS call per 100 messages, no SDK. */
export class ExpoPushSender implements PushSender {
  readonly enabled = true;
  private readonly logger = new Logger('ExpoPush');

  constructor(
    private readonly accessToken: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(messages: PushMessage[]) {
    const invalidTokens: string[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const response = await this.fetchImpl(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(
          batch.map(({ silent, ...m }) =>
            silent ? { ...m, sound: null, priority: 'normal' } : { ...m, sound: 'default' },
          ),
        ),
        // A hung call must not keep notices pending forever.
        signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Expo push service answered ${response.status}`);
      const { data } = (await response.json()) as { data: ExpoTicket[] };
      data.forEach((ticket, j) => {
        if (ticket.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[j]!.to);
        else if (ticket.status === 'error') {
          // Other refusals (message too big, bad credentials) must not pass unnoticed.
          this.logger.warn(`Expo refused a push: ${ticket.details?.error ?? ticket.message}`);
        }
      });
    }
    return { invalidTokens };
  }
}

export class DisabledPushSender implements PushSender {
  readonly enabled = false;
  async send() {
    return { invalidTokens: [] };
  }
}
