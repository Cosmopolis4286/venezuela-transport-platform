import type { SettingChange, SettingKey } from '@vtp/shared-types';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { settingsChanges } from './settlements.schema.js';

const fullName = sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`;

export interface SettingDelta {
  key: SettingKey;
  from: unknown;
  to: unknown;
  /** When it starts to apply; default now. */
  effectiveFrom?: Date;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Writes one history line per setting that really changed. Call it in the transaction of the change. */
export async function recordSettingChanges(
  db: Database | Transaction,
  input: {
    organizationId?: string;
    userId?: string;
    reason?: string;
    changes: SettingDelta[];
  },
): Promise<number> {
  const changed = input.changes.filter((c) => !same(c.from, c.to));
  if (!changed.length) return 0;
  await db.insert(settingsChanges).values(
    changed.map((c) => ({
      organizationId: input.organizationId ?? null,
      key: c.key,
      fromValue: c.from === null || c.from === undefined ? null : JSON.stringify(c.from),
      toValue: c.to === null || c.to === undefined ? null : JSON.stringify(c.to),
      reason: input.reason?.trim() || null,
      effectiveFrom: c.effectiveFrom ?? new Date(),
      changedByUserId: input.userId ?? null,
    })),
  );
  return changed.length;
}

/** The history, newest first. `scope`: only the platform's defaults, or one operator's changes. */
export async function listSettingChanges(
  db: Database,
  filter: {
    organizationId?: string;
    platformOnly?: boolean;
    key?: SettingKey;
    before?: Date;
    limit: number;
  },
): Promise<SettingChange[]> {
  const rows = await db
    .select({
      change: settingsChanges,
      organizationName: organizations.legalName,
      author: fullName,
    })
    .from(settingsChanges)
    .leftJoin(organizations, eq(organizations.id, settingsChanges.organizationId))
    .leftJoin(users, eq(users.id, settingsChanges.changedByUserId))
    .where(
      and(
        filter.organizationId
          ? eq(settingsChanges.organizationId, filter.organizationId)
          : undefined,
        filter.platformOnly ? isNull(settingsChanges.organizationId) : undefined,
        filter.key ? eq(settingsChanges.key, filter.key) : undefined,
        filter.before ? lt(settingsChanges.createdAt, filter.before) : undefined,
      ),
    )
    .orderBy(desc(settingsChanges.createdAt))
    .limit(filter.limit);
  return rows.map(({ change, organizationName, author }) => ({
    id: change.id,
    scope: change.organizationId ? 'organization' : 'platform',
    organization: change.organizationId
      ? { id: change.organizationId, name: organizationName ?? '' }
      : null,
    key: change.key,
    from: change.fromValue === null ? null : (JSON.parse(change.fromValue) as unknown),
    to: change.toValue === null ? null : (JSON.parse(change.toValue) as unknown),
    reason: change.reason,
    effectiveFrom: change.effectiveFrom.toISOString(),
    changedBy: change.changedByUserId ? { id: change.changedByUserId, name: author ?? '' } : null,
    createdAt: change.createdAt.toISOString(),
  }));
}
