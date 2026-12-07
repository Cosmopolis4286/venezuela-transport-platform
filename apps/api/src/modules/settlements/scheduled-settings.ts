import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';
import type { RefundTier } from '@vtp/shared-types';
import type { Database, Transaction } from '../../database/database.service.js';
import { recordSettingChanges } from './settings-history.js';
import { organizationPolicies, platformSettings, scheduledSettings } from './settlements.schema.js';

/** The settings that can be scheduled, for the platform and (commission and tiers) per operator. */
export const SCHEDULABLE_KEYS = [
  'commission_rate',
  'refund_tiers',
  'suburban_refund_tiers',
] as const;

const pending = (now: Date) =>
  and(
    isNull(scheduledSettings.appliedAt),
    isNull(scheduledSettings.cancelledAt),
    lte(scheduledSettings.effectiveFrom, now),
  );

/**
 * Applies every scheduled change whose date has come, oldest first, and returns how many. Cheap
 * when nothing is due (one indexed query), so the policy readers call it first; each change is
 * claimed with an update, so with several instances (or a rolled-back transaction) it is applied
 * once.
 */
export async function applyDueSettings(
  db: Database | Transaction,
  now = new Date(),
): Promise<number> {
  const [due] = await db
    .select({ id: scheduledSettings.id })
    .from(scheduledSettings)
    .where(pending(now))
    .limit(1);
  if (!due) return 0;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(scheduledSettings)
      .where(pending(now))
      .orderBy(asc(scheduledSettings.effectiveFrom), asc(scheduledSettings.createdAt));
    let applied = 0;
    for (const row of rows) {
      const claimed = await tx
        .update(scheduledSettings)
        .set({ appliedAt: now })
        .where(and(eq(scheduledSettings.id, row.id), isNull(scheduledSettings.appliedAt)))
        .returning({ id: scheduledSettings.id });
      if (!claimed.length) continue;
      const value: unknown = row.value === null ? null : JSON.parse(row.value);
      if (row.organizationId) await applyToOrganization(tx, row, value);
      else await applyToPlatform(tx, row, value);
      applied += 1;
    }
    return applied;
  });
}

type Row = typeof scheduledSettings.$inferSelect;

async function applyToPlatform(tx: Transaction, row: Row, value: unknown): Promise<void> {
  const [before] = await tx
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, 1))
    .for('update');
  if (!before || value === null) return;
  const stamp = { updatedByUserId: row.createdByUserId, updatedAt: new Date() };
  let from: unknown;
  if (row.key === 'commission_rate') {
    from = before.commissionRate;
    await tx
      .update(platformSettings)
      .set({ commissionRate: value as string, ...stamp })
      .where(eq(platformSettings.id, 1));
  } else if (row.key === 'refund_tiers') {
    from = before.refundTiers;
    await tx
      .update(platformSettings)
      .set({ refundTiers: value as RefundTier[], ...stamp })
      .where(eq(platformSettings.id, 1));
  } else if (row.key === 'suburban_refund_tiers') {
    from = before.suburbanRefundTiers;
    await tx
      .update(platformSettings)
      .set({ suburbanRefundTiers: value as RefundTier[], ...stamp })
      .where(eq(platformSettings.id, 1));
  } else return;
  await record(tx, row, from, value);
}

async function applyToOrganization(tx: Transaction, row: Row, value: unknown): Promise<void> {
  const organizationId = row.organizationId!;
  const [current] = await tx
    .select()
    .from(organizationPolicies)
    .where(eq(organizationPolicies.organizationId, organizationId))
    .for('update');
  let commissionRate = current?.commissionRate ?? null;
  let refundTiers = current?.refundTiers ?? null;
  let from: unknown;
  if (row.key === 'commission_rate') {
    from = commissionRate;
    commissionRate = value as string | null;
  } else if (row.key === 'refund_tiers') {
    from = refundTiers;
    refundTiers = value as RefundTier[] | null;
  } else return;
  const paymentCollection = current?.paymentCollection ?? null;
  const acceptsTripPacks = current?.acceptsTripPacks ?? false;
  if (commissionRate === null && refundTiers === null && !paymentCollection && !acceptsTripPacks) {
    await tx
      .delete(organizationPolicies)
      .where(eq(organizationPolicies.organizationId, organizationId));
  } else {
    const values = {
      commissionRate,
      refundTiers,
      paymentCollection,
      acceptsTripPacks,
      updatedByUserId: row.createdByUserId,
    };
    await tx
      .insert(organizationPolicies)
      .values({ organizationId, ...values })
      .onConflictDoUpdate({
        target: organizationPolicies.organizationId,
        set: { ...values, updatedAt: sql`now()` },
      });
  }
  await record(tx, row, from, value);
}

async function record(tx: Transaction, row: Row, from: unknown, to: unknown): Promise<void> {
  await recordSettingChanges(tx, {
    organizationId: row.organizationId ?? undefined,
    userId: row.createdByUserId ?? undefined,
    reason: row.reason ?? undefined,
    changes: [{ key: row.key, from, to, effectiveFrom: row.effectiveFrom }],
  });
}
