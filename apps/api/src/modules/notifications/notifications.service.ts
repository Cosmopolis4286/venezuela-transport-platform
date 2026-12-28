import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import {
  DEFAULT_LOCALE,
  groupInboxNotices,
  inQuietHours,
  NETWORK_TIME_ZONE,
  LOCALES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_APPS,
  NOTIFICATION_KIND_CATEGORY,
  noticeKindsForApp,
  notificationMessages,
  telegramMessages,
  type Locale,
  type InboxResponse,
  type NotificationKind,
  type NotificationPreference,
  type NotificationMessages,
  type NotificationText,
  type PushApp,
  type QuietHours,
  type RegisterPushDeviceRequest,
  type SetNotificationPreferenceRequest,
} from '@vtp/shared-types';
import { and, count, desc, eq, inArray, isNull, lt, lte } from 'drizzle-orm';
import { reportJobFailure } from '../../common/alerts/error-alerts.js';
import { DatabaseService } from '../../database/database.service.js';
import { MAILER, type Mailer } from '../../mail/mailer.js';
import { bookings, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { routes, stops } from '../network/network.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import {
  inboxNotices,
  notificationMutes,
  notificationQuietHours,
  notificationOutbox,
  notifications,
  pushDevices,
} from './notifications.schema.js';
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
      | 'tripPackId'
      | 'supportTicketId'
      | 'helpEntryId'
      | 'tourismBookingId'
      | 'orgPaymentsId'
      | 'screen';
    id: string;
  };
}

/**
 * Sends push notifications and e-mails after the fact (ADR-026). Never throws into the caller:
 * a notice that fails is logged, and the action that caused it has already happened.
 */
@Injectable()
export class NotificationsService implements BeforeApplicationShutdown, OnApplicationBootstrap {
  private sweeper?: NodeJS.Timeout;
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

  // --- Preferences (ADR-158) -------------------------------------------------------------------

  /** Every group of notices of this app with the channels the person keeps on. */
  async preferences(userId: string, app: PushApp): Promise<NotificationPreference[]> {
    const muted = await this.database.db
      .select()
      .from(notificationMutes)
      .where(eq(notificationMutes.userId, userId));
    return NOTIFICATION_CATEGORIES.filter((c) => NOTIFICATION_CATEGORY_APPS[c] === app).map(
      (category) => ({
        category,
        push: !muted.some((m) => m.category === category && m.channel === 'push'),
        email: !muted.some((m) => m.category === category && m.channel === 'email'),
      }),
    );
  }

  async setPreference(userId: string, input: SetNotificationPreferenceRequest): Promise<void> {
    const key = { userId, category: input.category, channel: input.channel };
    if (input.enabled) {
      await this.database.db
        .delete(notificationMutes)
        .where(
          and(
            eq(notificationMutes.userId, userId),
            eq(notificationMutes.category, input.category),
            eq(notificationMutes.channel, input.channel),
          ),
        );
    } else {
      await this.database.db.insert(notificationMutes).values(key).onConflictDoNothing();
    }
  }

  /** The people who turned this notice's group off, per channel; none for the ones that cannot. */
  private async mutedFor(notice: Notice, userIds: string[]) {
    const muted = { push: new Set<string>(), email: new Set<string>() };
    const category = NOTIFICATION_KIND_CATEGORY[notice.kind];
    if (!category || !userIds.length) return muted;
    const rows = await this.database.db
      .select()
      .from(notificationMutes)
      .where(
        and(inArray(notificationMutes.userId, userIds), eq(notificationMutes.category, category)),
      );
    for (const row of rows) muted[row.channel].add(row.userId);
    return muted;
  }

  // --- Quiet hours (ADR-212) -------------------------------------------------------------------

  async quietHours(userId: string): Promise<QuietHours | null> {
    const [row] = await this.database.db
      .select()
      .from(notificationQuietHours)
      .where(eq(notificationQuietHours.userId, userId));
    return row ? { startMinute: row.startMinute, endMinute: row.endMinute } : null;
  }

  async setQuietHours(userId: string, hours: QuietHours): Promise<void> {
    const values = { startMinute: hours.startMinute, endMinute: hours.endMinute };
    await this.database.db
      .insert(notificationQuietHours)
      .values({ userId, ...values })
      .onConflictDoUpdate({
        target: notificationQuietHours.userId,
        set: { ...values, updatedAt: new Date() },
      });
  }

  async clearQuietHours(userId: string): Promise<void> {
    await this.database.db
      .delete(notificationQuietHours)
      .where(eq(notificationQuietHours.userId, userId));
  }

  /** Of these people, the ones whose quiet hours include `now`; none for notices that always ring. */
  private async quietNow(notice: Notice, userIds: string[], now: Date): Promise<Set<string>> {
    const quiet = new Set<string>();
    if (!NOTIFICATION_KIND_CATEGORY[notice.kind] || !userIds.length) return quiet;
    const rows = await this.database.db
      .select()
      .from(notificationQuietHours)
      .where(inArray(notificationQuietHours.userId, userIds));
    if (!rows.length) return quiet;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: NETWORK_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const minute = at('hour') * 60 + at('minute');
    for (const row of rows) if (inQuietHours(row, minute)) quiet.add(row.userId);
    return quiet;
  }

  // --- Inbox (the bell in the web panels) ------------------------------------------------------

  /** The latest notices of a person and how many are unread. */
  async inbox(
    userId: string,
    limit = 30,
    app?: PushApp,
    grouped = false,
    onlyUnread = false,
  ): Promise<InboxResponse> {
    // An app lists its own notices plus the ones that always arrive (`app` omitted: all of them).
    const mine = and(
      eq(inboxNotices.userId, userId),
      app ? inArray(inboxNotices.kind, noticeKindsForApp(app)) : undefined,
    );
    const size = Math.min(Math.max(limit, 1), 100);
    // One more than asked, to know whether there are older ones (the screen's «ver más»).
    const fetched = await this.database.db
      .select()
      .from(inboxNotices)
      .where(onlyUnread ? and(mine, isNull(inboxNotices.readAt)) : mine)
      .orderBy(desc(inboxNotices.createdAt))
      .limit(size + 1);
    const rows = fetched.slice(0, size);
    const [unread] = await this.database.db
      .select({ n: count() })
      .from(inboxNotices)
      .where(and(mine, isNull(inboxNotices.readAt)));
    const details = await this.noticeDetails(userId, rows);
    const items = rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      reference:
        row.referenceKey && row.referenceId ? { key: row.referenceKey, id: row.referenceId } : null,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
      count: 1,
      ids: [row.id],
      detail: details.get(row.id) ?? null,
    }));
    // `unread` counts notices, not entries, so it does not change with the grouping.
    return {
      unread: unread?.n ?? 0,
      items: grouped ? groupInboxNotices(items) : items,
      hasMore: fetched.length > size,
    };
  }

  /**
   * What each notice is about in a few words (ADR-232): the stops of the ride, the route of the
   * booking, the code of the pack. Only for what belongs to the same person: a driver's notice
   * about a passenger's ride gets no detail. Language free (names and codes), so the apps and the
   * web show the same text; three queries at most, whatever the number of notices.
   */
  private async noticeDetails(
    userId: string,
    rows: {
      id: string;
      kind: string;
      referenceKey: string | null;
      referenceId: string | null;
    }[],
  ): Promise<Map<string, string>> {
    const idsOf = (key: string) => [
      ...new Set(
        rows.filter((r) => r.referenceKey === key && r.referenceId).map((r) => r.referenceId!),
      ),
    ];
    // An emergency alert is about somebody else's ride: the team that gets it sees what and where.
    const alertRideIds = [
      ...new Set(
        rows
          .filter((r) => r.kind === 'safety_alert' && r.referenceKey === 'rideId' && r.referenceId)
          .map((r) => r.referenceId!),
      ),
    ];
    const rideIds = idsOf('rideId').filter((id) => !alertRideIds.includes(id));
    const packIds = idsOf('tripPackId');
    const bookingIds = idsOf('bookingId');
    const { db } = this.database;
    const [rides, packs, books, alertRides] = await Promise.all([
      rideIds.length
        ? db
            .select({
              id: taxiRides.id,
              terminal: taxiRides.terminalStopId,
              from: taxiRides.fromStopId,
              to: taxiRides.toStopId,
              address: taxiRides.address,
            })
            .from(taxiRides)
            .where(and(inArray(taxiRides.id, rideIds), eq(taxiRides.passengerUserId, userId)))
        : [],
      packIds.length
        ? db
            .select({
              id: tripPacks.id,
              code: tripPacks.code,
              a: tripPacks.stopAId,
              b: tripPacks.stopBId,
            })
            .from(tripPacks)
            .where(and(inArray(tripPacks.id, packIds), eq(tripPacks.userId, userId)))
        : [],
      bookingIds.length
        ? db
            .select({
              id: bookings.id,
              code: bookings.code,
              from: bookings.fromStopId,
              to: bookings.toStopId,
            })
            .from(bookings)
            .where(and(inArray(bookings.id, bookingIds), eq(bookings.userId, userId)))
        : [],
      alertRideIds.length
        ? db
            .select({
              id: taxiRides.id,
              terminal: taxiRides.terminalStopId,
              from: taxiRides.fromStopId,
              to: taxiRides.toStopId,
              address: taxiRides.address,
              plate: vehicles.plate,
            })
            .from(taxiRides)
            .leftJoin(vehicles, eq(vehicles.id, taxiRides.vehicleId))
            .where(inArray(taxiRides.id, alertRideIds))
        : [],
    ]);
    const stopIds = new Set<string>();
    for (const r of [...rides, ...alertRides])
      for (const s of [r.terminal, r.from, r.to]) if (s) stopIds.add(s);
    for (const k of packs) for (const s of [k.a, k.b]) stopIds.add(s);
    for (const b of books) for (const s of [b.from, b.to]) stopIds.add(s);
    const names = new Map(
      stopIds.size
        ? (
            await db
              .select({ id: stops.id, name: stops.name })
              .from(stops)
              .where(inArray(stops.id, [...stopIds]))
          ).map((s) => [s.id, s.name] as const)
        : [],
    );
    const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
    const text = new Map<string, string>();
    for (const r of rides) {
      const from = name(r.from) ?? name(r.terminal);
      const to = name(r.to);
      text.set(r.id, from && to ? `${from} → ${to}` : (from ?? r.address));
    }
    for (const r of alertRides) {
      const from = name(r.from) ?? name(r.terminal);
      const to = name(r.to);
      const route = from && to ? `${from} → ${to}` : (from ?? r.address);
      text.set(r.id, [r.plate, route].filter(Boolean).join(' · '));
    }
    for (const k of packs) text.set(k.id, `${name(k.a)} ↔ ${name(k.b)} · ${k.code}`);
    for (const b of books) text.set(b.id, `${name(b.from)} → ${name(b.to)} · ${b.code}`);
    const out = new Map<string, string>();
    for (const row of rows) {
      const detail = row.referenceId ? text.get(row.referenceId) : undefined;
      if (detail) out.set(row.id, detail);
    }
    return out;
  }

  /** Marks one notice (or all of them) as read; never touches someone else's. */
  async markRead(userId: string, noticeIds?: string[]): Promise<void> {
    if (noticeIds && !noticeIds.length) return;
    await this.database.db
      .update(inboxNotices)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(inboxNotices.userId, userId),
          isNull(inboxNotices.readAt),
          noticeIds ? inArray(inboxNotices.id, noticeIds) : undefined,
        ),
      );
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
        notice && (notice.userIds.length || notice.address) ? this.enqueue(notice) : undefined,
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

  /** Retries what could not be delivered (the sweep runs every 30 s; tests call it themselves). */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.sweeper = setInterval(() => {
      this.sweep().catch((error: unknown) =>
        this.logger.error(`Notification retry failed: ${(error as Error).message}`),
      );
    }, SWEEP_MS);
    this.sweeper.unref();
  }

  /** Lets queued notices finish before the database pool closes on shutdown. */
  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.sweeper);
    await Promise.race([
      this.settled(),
      new Promise((resolve) => setTimeout(resolve, 10_000).unref()),
    ]);
  }

  // --- Outbox (ADR-155) ------------------------------------------------------------------------

  /** Saves the notice, tries it now, and keeps only what failed for the sweep. */
  private async enqueue(notice: Notice, now = new Date()): Promise<void> {
    const todo: Todo = {
      push: true,
      address: Boolean(notice.address),
      email: notice.email ? [...new Set(notice.userIds)] : [],
    };
    // The bell of the web panels: once per person, however many times delivery is retried.
    if (notice.userIds.length) {
      try {
        await this.database.db.insert(inboxNotices).values(
          [...new Set(notice.userIds)].map((userId) => ({
            userId,
            kind: notice.kind,
            referenceKey: notice.reference?.key ?? null,
            referenceId: notice.reference?.id ?? null,
          })),
        );
      } catch (error) {
        // The inbox is a convenience: never let it stop the push or the e-mail.
        this.logger.error(`Could not save an inbox notice: ${(error as Error).message}`);
      }
    }
    const [row] = await this.database.db
      .insert(notificationOutbox)
      .values({
        payload: serialize(notice) as unknown as Record<string, unknown>,
        todo: todo as unknown as Record<string, unknown>,
        // If this process dies mid-delivery, the sweep takes it up after this long.
        nextAttemptAt: new Date(now.getTime() + CLAIM_MS),
      })
      .returning({ id: notificationOutbox.id });
    await this.attempt(row!.id, notice, todo, 0);
  }

  /** Delivers what is left of a notice and updates or removes its outbox row. */
  private async attempt(id: string, notice: Notice, todo: Todo, attempts: number): Promise<void> {
    let left: Todo;
    let error: string | null = null;
    try {
      left = await this.deliver(notice, todo);
    } catch (e) {
      left = todo;
      error = (e as Error).message.slice(0, 500);
    }
    if (isDone(left)) {
      await this.database.db.delete(notificationOutbox).where(eq(notificationOutbox.id, id));
      return;
    }
    const next = attempts + 1;
    const dead = next >= RETRY_MS.length + 1;
    await this.database.db
      .update(notificationOutbox)
      .set({
        todo: left as unknown as Record<string, unknown>,
        attempts: next,
        status: dead ? 'dead' : 'pending',
        nextAttemptAt: new Date(Date.now() + (RETRY_MS[next - 1] ?? RETRY_MS.at(-1)!)),
        lastError: error ?? 'A channel failed',
      })
      .where(eq(notificationOutbox.id, id));
    // Gave up: tell the operator once (no names, only the kind and the error) so it is not found
    // days later; support retries it from «Entrega de avisos» (ADR-218).
    if (dead) {
      reportJobFailure(
        'notifications-dead',
        new Error(
          `A ${notice.kind} notice gave up after ${next} attempts: ${error ?? 'a channel failed'}`,
        ),
      );
    }
  }

  /**
   * Takes the due notices (one instance each, even with several) and delivers what is left.
   * `only` limits it to those notices (tests, which share a database with other test files).
   */
  async sweep(now = new Date(), only?: string[]): Promise<number> {
    const due = await this.database.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(notificationOutbox)
        .where(
          and(
            eq(notificationOutbox.status, 'pending'),
            lte(notificationOutbox.nextAttemptAt, now),
            only ? inArray(notificationOutbox.id, only) : undefined,
          ),
        )
        .orderBy(notificationOutbox.nextAttemptAt)
        .limit(50)
        .for('update', { skipLocked: true });
      if (rows.length) {
        await tx
          .update(notificationOutbox)
          .set({ nextAttemptAt: new Date(now.getTime() + CLAIM_MS) })
          .where(
            inArray(
              notificationOutbox.id,
              rows.map((r) => r.id),
            ),
          );
      }
      return rows;
    });
    for (const row of due) {
      await this.attempt(
        row.id,
        deserialize(row.payload as unknown as StoredNotice),
        row.todo as unknown as Todo,
        row.attempts,
      );
    }
    // Notices that gave up are kept a month for support, then dropped.
    await this.database.db
      .delete(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.status, 'dead'),
          lt(notificationOutbox.createdAt, new Date(now.getTime() - 30 * 86_400_000)),
        ),
      );
    return due.length;
  }

  /** Sends what `todo` lists and returns what is still undone (a failure worth retrying). */
  private async deliver(notice: Notice, todo: Todo): Promise<Todo> {
    const left: Todo = { push: false, address: false, email: [] };
    if (todo.address && notice.address && this.mailer.enabled) {
      const messages = notificationMessages(DEFAULT_LOCALE);
      const { title, body } = notice.text(messages, DEFAULT_LOCALE);
      try {
        await this.mailer.send({
          to: notice.address,
          subject: title,
          text: `${body}\n\n${messages.footer}`,
        });
      } catch (error) {
        this.logger.error(`Could not e-mail ${notice.kind}: ${(error as Error).message}`);
        left.address = true;
      }
    }
    const userIds = [...new Set(notice.userIds)];
    if (!userIds.length) return left;
    const muted = await this.mutedFor(notice, userIds);
    const quiet = await this.quietNow(notice, userIds, new Date());
    const pushIds = userIds.filter((id) => !muted.push.has(id));
    const devices =
      todo.push && this.push.enabled && pushIds.length
        ? await this.database.db
            .select()
            .from(pushDevices)
            .where(and(inArray(pushDevices.userId, pushIds), eq(pushDevices.app, notice.app)))
            .orderBy(desc(pushDevices.lastSeenAt))
        : [];
    const emailIds = todo.email.filter((id) => userIds.includes(id) && !muted.email.has(id));
    const people =
      emailIds.length && this.mailer.enabled
        ? await this.database.db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(inArray(users.id, emailIds))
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
          silent: quiet.has(device.userId) || undefined,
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
        left.push = true;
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

    // Telegram is tried once (a retry would repeat it in the chats that already got it).
    if (todo.push && this.telegramLinks.enabled) {
      await this.deliverTelegram(notice, pushIds, reference, log);
    }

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
        left.email.push(person.id);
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
    return left;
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

/** How often the sweep looks for notices to retry. */
const SWEEP_MS = 30_000;
/** A notice being delivered is not taken by the sweep for this long. */
const CLAIM_MS = 2 * 60_000;
/** Waits before each retry; a notice that still fails after the last one is given up. */
const RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000, 3 * 3_600_000];

/** What is left to do for a notice. */
interface Todo {
  push: boolean;
  address: boolean;
  /** People still to e-mail. */
  email: string[];
}

const isDone = (todo: Todo) => !todo.push && !todo.address && todo.email.length === 0;

/** A notice as stored: its text already written in every language. */
type StoredNotice = Omit<Notice, 'text'> & { texts: Record<Locale, NotificationText> };

function serialize(notice: Notice): StoredNotice {
  const { text, ...rest } = notice;
  const texts = Object.fromEntries(
    LOCALES.map((locale) => [locale, text(notificationMessages(locale), locale)]),
  ) as Record<Locale, NotificationText>;
  return { ...rest, texts };
}

function deserialize(stored: StoredNotice): Notice {
  const { texts, ...rest } = stored;
  return { ...rest, text: (_messages, locale) => texts[locale] ?? texts[DEFAULT_LOCALE] };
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
