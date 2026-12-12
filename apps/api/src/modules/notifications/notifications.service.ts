import { Inject, Injectable, Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import {
  DEFAULT_LOCALE,
  notificationMessages,
  telegramMessages,
  type Locale,
  type NotificationKind,
  type NotificationMessages,
  type NotificationText,
  type PushApp,
  type RegisterPushDeviceRequest,
} from '@vtp/shared-types';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { MAILER, type Mailer } from '../../mail/mailer.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { routes } from '../network/network.schema.js';
import { notifications, pushDevices } from './notifications.schema.js';
import { PUSH_SENDER, type PushSender } from './push-sender.js';
import { TelegramLinksService } from '../telegram/telegram-links.service.js';
import {
  TELEGRAM_SENDER,
  TelegramChatGoneError,
  type TelegramButton,
  type TelegramSender,
} from '../telegram/telegram-sender.js';

export interface Notice {
  kind: NotificationKind;
  /** People to notify. */
  userIds: string[];
  /** The text in each recipient's language (amounts and dates formatted for it). */
  text: (messages: NotificationMessages, locale: Locale) => NotificationText;
  /** Push goes to this app's devices only. */
  app: PushApp;
  email?: boolean;
  /**
   * An e-mail address with no account behind it yet (an invitation). Gets the Spanish text; it is
   * not logged, since the log is per user.
   */
  address?: string;
  /** What it is about; also passed to the app to open it. */
  reference?: {
    key:
      | 'bookingId'
      | 'tripId'
      | 'rideId'
      | 'organizationId'
      | 'applicationId'
      | 'invitationId'
      | 'tripPackId';
    id: string;
  };
}

/**
 * Sends push notifications and e-mails after the fact (ADR-026). Never throws into the caller:
 * a notice that fails is logged, and the action that caused it has already happened.
 */
@Injectable()
export class NotificationsService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly database: DatabaseService,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
    private readonly telegramLinks: TelegramLinksService,
    @Inject(TELEGRAM_SENDER) private readonly telegram: TelegramSender,
  ) {}

  // --- Devices --------------------------------------------------------------------------------

  /** Registers a device token for the caller; a token used by someone else moves to them. */
  async register(
    userId: string,
    sessionId: string,
    input: RegisterPushDeviceRequest,
  ): Promise<void> {
    const values = {
      userId,
      sessionId,
      app: input.app,
      platform: input.platform,
      locale: input.locale,
      lastSeenAt: new Date(),
    };
    await this.database.db
      .insert(pushDevices)
      .values({ token: input.token, ...values })
      .onConflictDoUpdate({ target: pushDevices.token, set: values });
  }

  async unregister(userId: string, token: string): Promise<void> {
    await this.database.db
      .delete(pushDevices)
      .where(and(eq(pushDevices.userId, userId), eq(pushDevices.token, token)));
  }

  /** What notices about a booking need: who, its code, route and boarding time. */
  async booking(bookingId: string) {
    const [row] = await this.database.db
      .select({
        userId: bookings.userId,
        code: bookings.code,
        departsAt: bookings.departsAt,
        route: routes.name,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .where(eq(bookings.id, bookingId));
    if (!row) throw new Error(`Booking ${bookingId} not found`);
    return row;
  }

  // --- Sending --------------------------------------------------------------------------------

  /** Queues a notice and returns at once. */
  send(notice: Notice): void {
    this.later(async () => notice);
  }

  /** Like `send`, but the notice (and the queries it needs) is built in the background too. */
  later(build: () => Promise<Notice | null>): void {
    const task = build()
      .then((notice) =>
        notice && (notice.userIds.length || notice.address) ? this.deliver(notice) : undefined,
      )
      .catch((error: unknown) =>
        this.logger.error(`Could not send a notification: ${(error as Error).message}`),
      )
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  /** Resolves when every queued notice was handled (tests, shutdown). */
  async settled(): Promise<void> {
    while (this.pending.size) await Promise.all([...this.pending]);
  }

  /** Lets queued notices finish before the database pool closes on shutdown. */
  async beforeApplicationShutdown(): Promise<void> {
    await Promise.race([
      this.settled(),
      new Promise((resolve) => setTimeout(resolve, 10_000).unref()),
    ]);
  }

  private async deliver(notice: Notice): Promise<void> {
    if (notice.address && this.mailer.enabled) {
      const messages = notificationMessages(DEFAULT_LOCALE);
      const { title, body } = notice.text(messages, DEFAULT_LOCALE);
      await this.mailer
        .send({ to: notice.address, subject: title, text: `${body}\n\n${messages.footer}` })
        .catch((error: unknown) =>
          this.logger.error(`Could not e-mail ${notice.kind}: ${(error as Error).message}`),
        );
    }
    const userIds = [...new Set(notice.userIds)];
    if (!userIds.length) return;
    const devices = this.push.enabled
      ? await this.database.db
          .select()
          .from(pushDevices)
          .where(and(inArray(pushDevices.userId, userIds), eq(pushDevices.app, notice.app)))
          .orderBy(desc(pushDevices.lastSeenAt))
      : [];
    const people =
      notice.email && this.mailer.enabled
        ? await this.database.db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    // The language of someone's most recently used device, Spanish otherwise.
    const localeOf = (userId: string): Locale =>
      devices.find((d) => d.userId === userId)?.locale ?? 'es';
    const reference = notice.reference?.id ?? null;
    const log: (typeof notifications.$inferInsert)[] = [];

    if (devices.length) {
      const messages = devices.map((device) => {
        const { title, body } = notice.text(notificationMessages(device.locale), device.locale);
        return {
          to: device.token,
          title,
          body,
          data: notice.reference ? { [notice.reference.key]: notice.reference.id } : undefined,
        };
      });
      const notified = [...new Set(devices.map((d) => d.userId))];
      try {
        const { invalidTokens } = await this.push.send(messages);
        if (invalidTokens.length) {
          await this.database.db
            .delete(pushDevices)
            .where(inArray(pushDevices.token, invalidTokens));
        }
        for (const userId of notified) {
          log.push({ userId, kind: notice.kind, channel: 'push', status: 'sent', reference });
        }
      } catch (error) {
        for (const userId of notified) {
          log.push({
            userId,
            kind: notice.kind,
            channel: 'push',
            status: 'failed',
            reference,
            error: (error as Error).message.slice(0, 500),
          });
        }
      }
    }

    if (this.telegramLinks.enabled) await this.deliverTelegram(notice, userIds, reference, log);

    for (const person of people) {
      if (!person.email) continue;
      const locale = localeOf(person.id);
      const messages = notificationMessages(locale);
      const { title, body } = notice.text(messages, locale);
      try {
        await this.mailer.send({
          to: person.email,
          subject: title,
          text: `${body}\n\n${messages.footer}`,
        });
        log.push({
          userId: person.id,
          kind: notice.kind,
          channel: 'email',
          status: 'sent',
          reference,
        });
      } catch (error) {
        log.push({
          userId: person.id,
          kind: notice.kind,
          channel: 'email',
          status: 'failed',
          reference,
          error: (error as Error).message.slice(0, 500),
        });
      }
    }
    if (log.length) await this.database.db.insert(notifications).values(log);
  }

  /** The same notice in the Telegram chats connected to these accounts (ADR-086). */
  private async deliverTelegram(
    notice: Notice,
    userIds: string[],
    reference: string | null,
    log: (typeof notifications.$inferInsert)[],
  ): Promise<void> {
    const chats = await this.telegramLinks.chatsOf(userIds, notice.app);
    for (const chat of chats) {
      const { title, body } = notice.text(notificationMessages(chat.locale), chat.locale);
      try {
        await this.telegram.send(chat.chatId, {
          text: `${title}\n${body}`,
          buttons: telegramButtons(notice, chat.locale),
        });
        log.push({
          userId: chat.userId,
          kind: notice.kind,
          channel: 'telegram',
          status: 'sent',
          reference,
        });
      } catch (error) {
        // The person blocked the bot or deleted the chat: stop writing to it.
        if (error instanceof TelegramChatGoneError) await this.telegramLinks.forget(chat.id);
        log.push({
          userId: chat.userId,
          kind: notice.kind,
          channel: 'telegram',
          status: 'failed',
          reference,
          error: (error as Error).message.slice(0, 500),
        });
      }
    }
  }
}

/** Buttons under a notice: a driver can take a new request, a passenger can rate a ride, right there. */
function telegramButtons(notice: Notice, locale: Locale): TelegramButton[][] | undefined {
  const ride = notice.reference?.key === 'rideId' ? notice.reference.id : null;
  if (!ride) return undefined;
  const m = telegramMessages(locale);
  if (notice.kind === 'taxi_requested' && notice.app === 'transport') {
    return [[{ text: m.driver.acceptButton, data: `accept:${ride}` }]];
  }
  if (notice.kind === 'taxi_completed' && notice.app === 'passenger') {
    return [[1, 2, 3, 4, 5].map((n) => ({ text: '⭐'.repeat(n), data: `p:rate:${ride}:${n}` }))];
  }
  return undefined;
}
