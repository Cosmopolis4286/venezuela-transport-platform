import { addDaysIso, DRIVER_PAYOUT_MINIMUM, type Currency } from '@vtp/shared-types';

/** Weekly payouts go out on Mondays from this hour, Venezuelan time (the API's `RUN_HOUR`). */
const PAYOUT_HOUR = 9;
const VENEZUELA_OFFSET_MS = 4 * 3_600_000;

/**
 * The day (`YYYY-MM-DD`, Venezuelan calendar) of the next weekly payout: this Monday if it has
 * not reached 9:00 yet, otherwise the next one.
 */
export function nextPayoutDay(now: number): string {
  const local = new Date(now - VENEZUELA_OFFSET_MS);
  const today = local.toISOString().slice(0, 10);
  const weekday = local.getUTCDay(); // 0 = Sunday
  if (weekday === 1 && local.getUTCHours() < PAYOUT_HOUR) return today;
  const ahead = (8 - weekday) % 7 || 7;
  return addDaysIso(today, ahead);
}

/** Sum of the positive balances and of what is owed, per currency (amounts as `"12.34"`). */
export function balanceTotals(
  balances: readonly { currency: Currency; balance: string }[],
): Record<Currency, { toCollect: number; owed: number }> {
  const totals: Record<Currency, { toCollect: number; owed: number }> = {
    USD: { toCollect: 0, owed: 0 },
    VES: { toCollect: 0, owed: 0 },
  };
  for (const { currency, balance } of balances) {
    const amount = Number(balance);
    if (amount >= 0) totals[currency].toCollect += amount;
    else totals[currency].owed += -amount;
  }
  return totals;
}

/** How much more is needed for the weekly payout to include this balance; 0 when it reaches it. */
export function missingForPayout(toCollect: number, currency: Currency): number {
  const minimum = Number(DRIVER_PAYOUT_MINIMUM[currency]);
  return toCollect > 0 && toCollect < minimum ? minimum - toCollect : 0;
}

/** Share of the debt limit already used (0 to 1) and what is left before the limit. */
export function debtUse(owed: number, limit: string): { share: number; left: number } {
  const max = Number(limit);
  return { share: Math.min(1, owed / max), left: Math.max(0, max - owed) };
}

/** A payout account number shown without exposing it: «•••• 1234», or a wallet as «TXyz…9aBc». */
export function maskAccount(account: string): string {
  const value = account.trim();
  if (value.length > 14) return `${value.slice(0, 4)}…${value.slice(-4)}`;
  return `•••• ${value.slice(-4)}`;
}
