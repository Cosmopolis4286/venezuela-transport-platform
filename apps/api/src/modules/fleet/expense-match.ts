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

const sameAmount = (a: string, b: string) => Number(a).toFixed(2) === Number(b).toFixed(2);

/** Same kind, currency, amount and day: the system may link them on its own (ADR-294). */
export function isIdenticalExpense(a: MatchableExpense, b: MatchableExpense): boolean {
  return (
    a.kind === b.kind &&
    a.currency === b.currency &&
    sameAmount(a.amount, b.amount) &&
    a.spentOn === b.spentOn
  );
}

/** Whether linking a company cost to a shared one must be explained (amount or kind differ). */
export function coverNeedsNote(
  cost: Pick<MatchableExpense, 'kind' | 'amount'>,
  shared: Pick<MatchableExpense, 'kind' | 'amount'>,
): boolean {
  return cost.kind !== shared.kind || !sameAmount(cost.amount, shared.amount);
}
