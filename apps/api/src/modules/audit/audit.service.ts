import { Injectable, Logger } from '@nestjs/common';
import { and, count, eq, gt, inArray, min } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { auditEvents } from './audit.schema.js';

export interface AuditEntry {
  action: string;
  actorUserId?: string | null;
  targetType?: string;
  targetId?: string;
  ip?: string | null;
  /** Identifiers and flags only — never secrets, tokens, codes or raw personal data. */
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly database: DatabaseService) {}

  /** Best effort: an audit failure is logged but never breaks the user's request. */
  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.database.db.insert(auditEvents).values({
        action: entry.action,
        actorUserId: entry.actorUserId ?? null,
        targetType: entry.targetType,
        targetId: entry.targetId,
        ip: entry.ip ?? null,
        metadata: entry.metadata,
      });
    } catch (error) {
      this.logger.error(
        `Failed to record audit event ${entry.action}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * How many of these actions were recorded since `since` for one address or one target. Used as
   * a counter for abuse limits (failed sign-ins, codes asked, guests) without extra tables.
   */
  async countRecent(filter: {
    actions: string[];
    ip?: string | null;
    targetId?: string;
    since: Date;
  }): Promise<number> {
    const [row] = await this.database.db
      .select({ total: count() })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.action, filter.actions),
          gt(auditEvents.createdAt, filter.since),
          filter.ip ? eq(auditEvents.ip, filter.ip) : undefined,
          filter.targetId ? eq(auditEvents.targetId, filter.targetId) : undefined,
        ),
      );
    return row?.total ?? 0;
  }

  /** When the oldest event of this kind inside the window happened (null if none). */
  async oldestRecent(filter: {
    actions: string[];
    targetId?: string;
    since: Date;
  }): Promise<Date | null> {
    const [row] = await this.database.db
      .select({ at: min(auditEvents.createdAt) })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.action, filter.actions),
          gt(auditEvents.createdAt, filter.since),
          filter.targetId ? eq(auditEvents.targetId, filter.targetId) : undefined,
        ),
      );
    return row?.at ?? null;
  }
}
