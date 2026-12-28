import { createHash } from 'node:crypto';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  PLATFORM_ROLES,
  platformRoleHasPermission,
  RECONCILIATION_APPROVAL_DAYS,
  RECONCILIATION_CHECK_LABELS,
  RECONCILIATION_WINDOW_DAYS,
  type ReconciliationCheck,
  type ReconciliationFinding,
  type ReconciliationReport,
} from '@vtp/shared-types';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { users } from '../identity/identity.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const CHECK_EVERY_MS = 6 * 60 * 60_000;
/** The same set of differences is told once; if it is still there a week later, again. */
const REPEAT_AFTER_DAYS = 7;
const EXAMPLES = 10;
const AUDIT_ACTION = 'settlement.reconciliation_flagged';
const LOCK_KEY = 'settlement.reconciliation';

const financeRoles = () =>
  PLATFORM_ROLES.filter((role) => platformRoleHasPermission(role, 'finance.manage'));

/** A stable fingerprint of what differs, so an unchanged problem does not e-mail finance daily. */
export function fingerprint(findings: readonly ReconciliationFinding[]): string {
  const text = [...findings]
    .sort((a, b) => a.check.localeCompare(b.check))
    .map((f) => `${f.check}:${f.count}:${[...f.examples].sort().join(',')}`)
    .join('|');
  return createHash('sha256').update(text).digest('hex').slice(0, 32);
}

/**
 * Daily reconciliation of the money records (ADR-213): confirmed payments against the earnings
 * written for them, and payouts waiting too long for their second approval. It only reads and
 * tells; it never changes a balance. Finance gets an e-mail only when something does not add up,
 * and an unchanged set of differences is not told again for a week.
 */
@Injectable()
export class ReconciliationService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ReconciliationService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call run() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      this.run().catch((error: unknown) =>
        this.logger.error(`Reconciliation failed: ${(error as Error).message}`),
      );
    }, CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Every difference found right now (read only). */
  async check(): Promise<ReconciliationReport> {
    const db = this.database.db;
    const found = async (check: ReconciliationCheck, query: ReturnType<typeof sql>) => {
      const rows = (await db.execute(query)).rows as { id: string }[];
      return rows.length
        ? [{ check, count: rows.length, examples: rows.slice(0, EXAMPLES).map((r) => r.id) }]
        : [];
    };
    // Counts are capped by the queries' limit; the point is to look, not to list everything. Only
    // the last RECONCILIATION_WINDOW_DAYS days are read, so the cost does not grow with history.
    const findings: ReconciliationFinding[] = [
      // A payment confirmed more than an hour ago must have made its booking earn.
      ...(await found(
        'payment_without_earning',
        sql`select distinct p.booking_id::text as id from payments p
            where p.status = 'confirmed' and p.booking_id is not null
              and p.confirmed_at < now() - interval '1 hour'
              and p.confirmed_at >= now() - make_interval(days => ${RECONCILIATION_WINDOW_DAYS})
              and not exists (select 1 from settlement_entries e
                              where e.booking_id = p.booking_id and e.kind = 'booking')
            limit 500`,
      )),
      // The reverse: an earning paid through the platform with no confirmed payment behind it.
      ...(await found(
        'earning_without_payment',
        sql`select e.booking_id::text as id from settlement_entries e
            where e.kind = 'booking' and e.collected_by = 'platform'
              and e.payment_method is not null and e.payment_method not in ('cash', 'trip_pack')
              and e.created_at < now() - interval '1 hour'
              and e.created_at >= now() - make_interval(days => ${RECONCILIATION_WINDOW_DAYS})
              and not exists (select 1 from payments p
                              where p.booking_id = e.booking_id and p.confirmed_at is not null)
            limit 500`,
      )),
      ...(await found(
        'approval_stuck',
        sql`select o.id::text as id from payouts o
            where o.voided_at is null
              and o.created_at < now() - make_interval(days => ${RECONCILIATION_APPROVAL_DAYS})
              and ((o.approvals_needed > 0 and cardinality(o.approved_by) < o.approvals_needed)
                   or o.void_requested_at is not null)
            limit 500`,
      )),
    ];
    return { checkedAt: new Date().toISOString(), findings };
  }

  /** Looks, and e-mails finance when something is new. Returns whether it told anyone. */
  async run(): Promise<boolean> {
    const { findings } = await this.check();
    if (!findings.length) return false;
    const key = fingerprint(findings);
    const mark = await this.database.db.transaction(async (tx) => {
      // One instance at a time: the others skip this round instead of telling twice.
      const [lock] = (
        await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${LOCK_KEY})) as ok`)
      ).rows as { ok: boolean }[];
      if (!lock?.ok) return false;
      const since = new Date(Date.now() - REPEAT_AFTER_DAYS * 24 * 60 * 60_000);
      const [seen] = await tx
        .select({ id: auditEvents.id })
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.action, AUDIT_ACTION),
            eq(auditEvents.targetId, key),
            gt(auditEvents.createdAt, since),
          ),
        )
        .limit(1);
      if (seen) return false;
      await tx.insert(auditEvents).values({
        action: AUDIT_ACTION,
        targetType: 'reconciliation',
        targetId: key,
        metadata: { findings: findings.map((f) => ({ check: f.check, count: f.count })) },
      });
      return true;
    });
    if (!mark) return false;
    const lines = findings.map((f) => `${RECONCILIATION_CHECK_LABELS[f.check]}: ${f.count}.`);
    this.notifications.later(async () => ({
      // `safety_alert` has no category, so it always arrives (as in ADR-207).
      kind: 'safety_alert',
      userIds: (
        await this.database.db
          .select({ id: users.id })
          .from(users)
          .where(inArray(users.platformRole, financeRoles()))
      ).map((u) => u.id),
      app: 'transport',
      email: true,
      reference: { key: 'screen', id: 'reconciliation' },
      text: (m) => m.reconciliationMismatch(lines),
    }));
    return true;
  }
}
