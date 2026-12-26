import {
  EXPENSE_MATCH_DAYS,
  EXPENSE_MATCH_TOLERANCE_PERCENT,
  type Currency,
  type ExpenseKind,
} from '@vtp/shared-types';

export interface MatchableExpense {
  kind: ExpenseKind;
  currency: Currency;
  amount: string;
  /** Venezuelan calendar day, `YYYY-MM-DD`. */
  spentOn: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const daysBetween = (a: string, b: string) =>
  Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;

/**
 * Whether a company cost and a cost a driver shared look like the same money (ADR-293): same
 * kind and currency, within `EXPENSE_MATCH_DAYS` days, amounts within
 * `EXPENSE_MATCH_TOLERANCE_PERCENT` of the larger one. It only suggests: a person links them.
 */
export function looksLikeSameExpense(a: MatchableExpense, b: MatchableExpense): boolean {
  if (a.kind !== b.kind || a.currency !== b.currency) return false;
  if (daysBetween(a.spentOn, b.spentOn) > EXPENSE_MATCH_DAYS) return false;
  const [x, y] = [Number(a.amount), Number(b.amount)];
  const larger = Math.max(x, y);
  return larger > 0 && Math.abs(x - y) <= (larger * EXPENSE_MATCH_TOLERANCE_PERCENT) / 100;
}
