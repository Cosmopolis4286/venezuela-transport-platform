import { and, eq, sql } from 'drizzle-orm';
import type { Transaction } from '../../database/database.service.js';
import { weeklyDeduction } from './advance-math.js';
import { driverAdvanceRepayments, driverAdvances } from './advances.schema.js';

/**
 * Writes a repayment and moves the advance to `repaid` when nothing is left. The advance row must
 * be locked (`for update`) by the caller, who also checked `amount` is not above what is left.
 */
export async function recordRepayment(
  tx: Transaction,
  advanceId: string,
  amount: string,
  source: { kind: 'payout'; payoutId: string } | { kind: 'report'; reportId: string },
): Promise<void> {
  await tx.insert(driverAdvanceRepayments).values({
    advanceId,
    amount,
    source: source.kind,
    payoutId: source.kind === 'payout' ? source.payoutId : null,
    reportId: source.kind === 'report' ? source.reportId : null,
  });
  await tx
    .update(driverAdvances)
    .set({
      repaid: sql`${driverAdvances.repaid} + ${amount}::numeric`,
      status: sql`case when ${driverAdvances.repaid} + ${amount}::numeric >= ${driverAdvances.amount} then 'repaid' else ${driverAdvances.status} end`,
      repaidAt: sql`case when ${driverAdvances.repaid} + ${amount}::numeric >= ${driverAdvances.amount} then now() else ${driverAdvances.repaidAt} end`,
      updatedAt: new Date(),
    })
    .where(eq(driverAdvances.id, advanceId));
}

/**
 * What a weekly payout keeps for the driver's delivered advance on this line (ADR-310), or null
 * when there is none. Locks the advance, so two runs never keep the same money twice.
 */
export async function advanceDeductionFor(
  tx: Transaction,
  userId: string,
  organizationId: string,
  payout: string,
  percent: number,
): Promise<{ advanceId: string; deduction: string } | null> {
  const [advance] = await tx
    .select({ id: driverAdvances.id, amount: driverAdvances.amount, repaid: driverAdvances.repaid })
    .from(driverAdvances)
    .where(
      and(
        eq(driverAdvances.userId, userId),
        eq(driverAdvances.organizationId, organizationId),
        eq(driverAdvances.status, 'sent'),
      ),
    )
    .for('update');
  if (!advance) return null;
  const left = (Number(advance.amount) - Number(advance.repaid)).toFixed(2);
  const deduction = weeklyDeduction(payout, left, percent);
  return Number(deduction) > 0 ? { advanceId: advance.id, deduction } : null;
}
