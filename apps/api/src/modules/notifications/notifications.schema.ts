import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { LOCALES, NOTIFICATION_KINDS, PUSH_APPS, PUSH_PLATFORMS } from '@vtp/shared-types';
import { sessions, users } from '../identity/identity.schema.js';

export const pushApp = pgEnum('push_app', PUSH_APPS);
export const pushPlatform = pgEnum('push_platform', PUSH_PLATFORMS);
export const notificationLocale = pgEnum('notification_locale', LOCALES);
export const notificationKind = pgEnum('notification_kind', NOTIFICATION_KINDS);
export const notificationChannel = pgEnum('notification_channel', ['push', 'email', 'telegram']);
export const notificationStatus = pgEnum('notification_status', ['sent', 'failed']);

/** A phone (or browser) where someone gets push notifications; one row per Expo token. */
export const pushDevices = pgTable(
  'push_devices',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // The session that registered it: when that session is revoked (sign-out, password reset,
    // reissued code) the device stops getting this person's notices (ADR-071).
    sessionId: uuid().references(() => sessions.id, { onDelete: 'cascade' }),
    token: text().notNull(),
    app: pushApp().notNull(),
    platform: pushPlatform().notNull(),
    locale: notificationLocale().notNull().default('es'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A token belongs to whoever signed in last on that device.
    uniqueIndex('push_devices_token_key').on(t.token),
    index('push_devices_user_idx').on(t.userId),
    index('push_devices_session_idx').on(t.sessionId),
  ],
);

/** What was sent to whom, for support and to avoid repeats. Message bodies are not stored. */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: notificationKind().notNull(),
    channel: notificationChannel().notNull(),
    status: notificationStatus().notNull(),
    /** The booking, trip or taxi ride it is about. */
    reference: text(),
    error: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)],
);

/**
 * Notices not yet delivered (ADR-155). A notice is saved here before it is sent and removed once
 * every channel worked, so a restart or a provider outage does not lose it: a sweep retries what
 * is left, later each time, and gives up (`dead`) after a few attempts.
 */
export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The notice with its text already written in every language. */
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    /** What is still to be done: push, the invitation address, and the people left to e-mail. */
    todo: jsonb().$type<Record<string, unknown>>().notNull(),
    status: text({ enum: ['pending', 'dead'] })
      .notNull()
      .default('pending'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull(),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notification_outbox_due_idx').on(t.status, t.nextAttemptAt)],
);

/** Groups of notices a person turned off, per channel (ADR-158). Absent means on. */
export const notificationMutes = pgTable(
  'notification_mutes',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text().notNull(),
    channel: text({ enum: ['push', 'email'] }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.category, t.channel] })],
);

/** A person's quiet hours (ADR-212): minutes since midnight in Venezuelan time; push goes without sound. */
export const notificationQuietHours = pgTable('notification_quiet_hours', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  startMinute: integer().notNull(),
  endMinute: integer().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * The in-app inbox behind the bell in the web panels: one row per notice and person, written when
 * the notice is queued whatever channels they use. No text is stored (the screen words it from the
 * kind); `reference` says what it is about so it can open it.
 */
export const inboxNotices = pgTable(
  'inbox_notices',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: notificationKind().notNull(),
    referenceKey: text(),
    referenceId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('inbox_notices_user_idx').on(t.userId, t.createdAt)],
);

export type PushDeviceRow = typeof pushDevices.$inferSelect;
