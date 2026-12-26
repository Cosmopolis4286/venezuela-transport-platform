import { addAmounts, negateAmount, type Currency } from '@vtp/shared-types';

export type Amounts = { currency: Currency; amount: string }[];

/** Adds the amounts of the same currency; the result is sorted by currency. */
export function mergeAmounts(...lists: Amounts[]): Amounts {
  const sums = new Map<Currency, string>();
  for (const { currency, amount } of lists.flat()) {
    sums.set(currency, addAmounts(sums.get(currency) ?? '0.00', amount));
  }
  return [...sums.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, amount }));
}

/**
 * Earned minus the company's costs and the costs drivers shared (ADR-290). Currencies are never
 * converted: a currency with costs gets a result when the unit also earned in it, or earned
 * nothing at all; a currency with only earnings has no result (its costs are unknown, not zero).
 */
export function unitResult(
  earned: Amounts,
  companyCosts: Amounts,
  sharedCosts: Amounts,
): { costs: Amounts; net: Amounts; atLoss: boolean } {
  const costs = mergeAmounts(companyCosts, sharedCosts);
  const net = costs
    .filter((cost) => earned.length === 0 || earned.some((e) => e.currency === cost.currency))
    .map((cost) => ({
      currency: cost.currency,
      amount: addAmounts(
        earned.find((e) => e.currency === cost.currency)?.amount ?? '0.00',
        negateAmount(cost.amount),
      ),
    }));
  return { costs, net, atLoss: net.some((n) => Number(n.amount) < 0) };
}
