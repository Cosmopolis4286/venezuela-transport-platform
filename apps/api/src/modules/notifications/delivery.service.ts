import { Injectable } from '@nestjs/common';
import {
  DELIVERY_CHANNELS,
  DELIVERY_STATUSES,
  NOTIFICATION_KINDS,
  type DeliveryOverview,
  type NotificationKind,
} from '@vtp/shared-types';
import { and, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { users } from '../identity/identity.schema.js';
import { notificationOutbox, notifications } from './notifications.schema.js';

export interface DeliveryFilter {
  status?: string;
  channel?: string;
  kind?: string;
  userId?: string;
  limit?: number;
}

/** What support sees of the notification pipeline: the delivery log and the retry queue. */
@Injectable()
export class DeliveryService {
  constructor(private readonly database: DatabaseService) {}

  async overview(filter: DeliveryFilter = {}): Promise<DeliveryOverview> {
    const db = this.database.db;
    const since = new Date(Date.now() - 24 * 3_600_000);
    const status = DELIVERY_STATUSES.find((s) => s === filter.status);
    const channel = DELIVERY_CHANNELS.find((c) => c === filter.channel);
    const kind = NOTIFICATION_KINDS.find((k) => k === filter.kind);
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 200);

    const recent = await db
      .select({ status: notifications.status, n: count() })
      .from(notifications)
      .where(gte(notifications.createdAt, since))
      .groupBy(notifications.status);
    const waiting = await db
      .select({ status: notificationOutbox.status, n: count() })
      .from(notificationOutbox)
      .groupBy(notificationOutbox.status);
    const queue = await db
      .select()
      .from(notificationOutbox)
      // Given-up notices first, then the next to be retried.
      .orderBy(
        sql`case when ${notificationOutbox.status} = 'dead' then 0 else 1 end`,
        notificationOutbox.nextAttemptAt,
      )
      .limit(50);
    const records = await db
      .select({
        id: notifications.id,
        userId: notifications.userId,
        email: users.email,
        kind: notifications.kind,
        channel: notifications.channel,
        status: notifications.status,
        reference: notifications.reference,
        error: notifications.error,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(users, eq(users.id, notifications.userId))
      .where(
        and(
          status ? eq(notifications.status, status) : undefined,
          channel ? eq(notifications.channel, channel) : undefined,
          kind ? eq(notifications.kind, kind) : undefined,
          filter.userId && /^[0-9a-f-]{36}$/i.test(filter.userId)
            ? eq(notifications.userId, filter.userId)
            : undefined,
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(limit);

    const total = (rows: { status: string; n: number }[], key: string) =>
      rows.find((r) => r.status === key)?.n ?? 0;
    return {
      last24h: { sent: total(recent, 'sent'), failed: total(recent, 'failed') },
      pending: total(waiting, 'pending'),
      dead: total(waiting, 'dead'),
      queue: queue.map((row) => {
        const payload = row.payload as { kind?: string; userIds?: unknown };
        return {
          id: row.id,
          kind: (NOTIFICATION_KINDS as readonly string[]).includes(payload.kind ?? '')
            ? (payload.kind as NotificationKind)
            : null,
          recipients: Array.isArray(payload.userIds) ? payload.userIds.length : 0,
          status: row.status,
          attempts: row.attempts,
          nextAttemptAt: row.nextAttemptAt.toISOString(),
          lastError: row.lastError,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      records: records.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  /** Puts a notice that gave up back in the queue, to be tried again on the next sweep. */
  async retry(id: string): Promise<boolean> {
    const rows = await this.database.db
      .update(notificationOutbox)
      .set({ status: 'pending', attempts: 0, nextAttemptAt: new Date() })
      .where(and(eq(notificationOutbox.id, id), inArray(notificationOutbox.status, ['dead'])))
      .returning({ id: notificationOutbox.id });
    return rows.length > 0;
  }
}
