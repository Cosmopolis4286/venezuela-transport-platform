import { fromScaled, toScaled } from '../payments/money.js';

/**
 * How much of a weekly payout is kept to repay an advance (ADR-310): the share of the payout set by
 * the administrator, never more than what is still owed, rounded down to cents. All in cents, so
 * there are no float errors.
 */
export function weeklyDeduction(payout: string, outstanding: string, percent: number): string {
  const share = (toScaled(payout, 2) * BigInt(Math.round(percent))) / 100n;
  const owed = toScaled(outstanding, 2);
  const kept = share < owed ? share : owed;
  return fromScaled(kept > 0n ? kept : 0n, 2);
}

/** What is still owed on an advance: `amount - repaid`, never below zero. */
export function outstandingOf(amount: string, repaid: string): string {
  const left = toScaled(amount, 2) - toScaled(repaid, 2);
  return fromScaled(left > 0n ? left : 0n, 2);
}
