import type { ChangeEntity, ChangeRecord } from '@vtp/shared-types';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { users } from '../identity/identity.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { changeHistory } from './history.schema.js';

export interface ChangeDelta {
  key: string;
  label?: string | null;
  from: unknown;
  to: unknown;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const encode = (value: unknown) =>
  value === null || value === undefined ? null : JSON.stringify(value);

/** One history row per value that really changed. Call it in the transaction of the change. */
export async function recordChanges(
  db: Database | Transaction,
  input: {
    entity: ChangeEntity;
    organizationId?: string | null;
    userId?: string | null;
    changes: ChangeDelta[];
  },
): Promise<number> {
  const changed = input.changes.filter((c) => !same(c.from, c.to));
  if (!changed.length) return 0;
  await db.insert(changeHistory).values(
    changed.map((c) => ({
      entity: input.entity,
      key: c.key,
      label: c.label ?? null,
      organizationId: input.organizationId ?? null,
      fromValue: encode(c.from),
      toValue: encode(c.to),
      changedByUserId: input.userId ?? null,
    })),
  );
  return changed.length;
}

const fullName = sql<string>`trim(coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, ''))`;

/** The history, newest first. */
export async function listChanges(
  db: Database,
  filter: {
    entities?: readonly ChangeEntity[];
    organizationId?: string;
    before?: Date;
    limit: number;
  },
): Promise<ChangeRecord[]> {
  const rows = await db
    .select({
      change: changeHistory,
      organizationName: sql<
        string | null
      >`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
      userName: fullName,
    })
    .from(changeHistory)
    .leftJoin(organizations, eq(organizations.id, changeHistory.organizationId))
    .leftJoin(users, eq(users.id, changeHistory.changedByUserId))
    .where(
      and(
        filter.entities?.length ? sql`${changeHistory.entity} in ${filter.entities}` : undefined,
        filter.organizationId ? eq(changeHistory.organizationId, filter.organizationId) : undefined,
        filter.before ? lt(changeHistory.createdAt, filter.before) : undefined,
      ),
    )
    .orderBy(desc(changeHistory.createdAt), desc(changeHistory.id))
    .limit(filter.limit);
  const parse = (text: string | null) => (text === null ? null : (JSON.parse(text) as unknown));
  return rows.map(({ change, organizationName, userName }) => ({
    id: change.id,
    entity: change.entity,
    key: change.key,
    label: change.label,
    organization:
      change.organizationId && organizationName
        ? { id: change.organizationId, name: organizationName }
        : null,
    from: parse(change.fromValue),
    to: parse(change.toValue),
    changedBy: change.changedByUserId
      ? { id: change.changedByUserId, name: userName || 'Usuario' }
      : null,
    createdAt: change.createdAt.toISOString(),
  }));
}
