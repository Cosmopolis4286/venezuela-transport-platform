import { PLATFORM_ROLES, platformRoleHasPermission, type Currency } from '@vtp/shared-types';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseService } from '../../database/database.service.js';
import { users } from '../identity/identity.schema.js';
import { toScaled } from '../payments/money.js';
import { platformSettings } from './settlements.schema.js';

type Db = Pick<DatabaseService['db'], 'select'>;

const financeRoles = () =>
  PLATFORM_ROLES.filter((role) => platformRoleHasPermission(role, 'finance.manage'));

/** Active people who can record and approve payouts. With fewer than 2, one may approve alone. */
export async function financePeople(db: Db): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(users)
    .where(and(inArray(users.platformRole, financeRoles()), eq(users.status, 'active')));
  return row?.total ?? 0;
}

export async function payoutApprovalSettings(db: Db) {
  const [row] = await db
    .select({
      usd: platformSettings.payoutApprovalUsd,
      ves: platformSettings.payoutApprovalVes,
      required: platformSettings.payoutApprovalsRequired,
    })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1));
  return row ?? { usd: '100.00', ves: '4000.00', required: 1 };
}

/** How many other people must approve a payout of this size (0: none, it is under the threshold). */
export async function approvalsNeededFor(
  db: Db,
  currency: Currency,
  amount: string,
): Promise<number> {
  const settings = await payoutApprovalSettings(db);
  const threshold = currency === 'USD' ? settings.usd : settings.ves;
  return toScaled(amount, 2) >= toScaled(threshold, 2) ? settings.required : 0;
}

/**
 * Approvals that count today: never more than the other finance people available, and at least
 * one (with a single finance person that person approves alone, ADR-209).
 */
export function effectiveApprovals(needed: number, people: number): number {
  return Math.min(needed, Math.max(1, people - 1));
}
