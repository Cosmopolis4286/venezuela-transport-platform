import type { CashAmount, TripClosure, TripClosureDiscrepancyKind } from '@vtp/shared-types';

type Currency = CashAmount['currency'];

const ORDER: Currency[] = ['USD', 'VES'];

const cents = (amount: string) => Math.round(Number.parseFloat(amount) * 100);

/** Adds amounts of the same currency together: one entry per currency, USD first. */
export function addAmounts(items: readonly CashAmount[]): CashAmount[] {
  const totals = new Map<Currency, number>();
  for (const item of items) {
    const value = cents(item.amount);
    if (Number.isFinite(value)) totals.set(item.currency, (totals.get(item.currency) ?? 0) + value);
  }
  return ORDER.filter((currency) => totals.has(currency)).map((currency) => ({
    currency,
    amount: ((totals.get(currency) ?? 0) / 100).toFixed(2),
  }));
}

/** The money behind one kind of discrepancy (`cash_short` / `cash_over`) across closures. */
export function discrepancyTotal(
  closures: readonly TripClosure[],
  kind: Extract<TripClosureDiscrepancyKind, 'cash_short' | 'cash_over'>,
): CashAmount[] {
  return addAmounts(
    closures.flatMap((closure) =>
      closure.discrepancies.flatMap((d) =>
        d.kind === kind && d.currency && d.amount
          ? [{ currency: d.currency, amount: d.amount }]
          : [],
      ),
    ),
  );
}

/** Bookings paid on board whose passenger never boarded, across closures. */
export const unboardedTotal = (closures: readonly TripClosure[]) =>
  closures.reduce(
    (sum, closure) =>
      sum +
      closure.discrepancies.reduce(
        (n, d) => (d.kind === 'unboarded_cash_bookings' ? n + (d.count ?? 0) : n),
        0,
      ),
    0,
  );

export const CLOSURE_PERIODS = [7, 30, 90] as const;
export type ClosurePeriod = (typeof CLOSURE_PERIODS)[number];
export const DEFAULT_PERIOD: ClosurePeriod = 30;

/** Closures of the trips that ran on or after `since` (a `YYYY-MM-DD` date). */
export const sinceDate = (closures: readonly TripClosure[], since: string) =>
  closures.filter((closure) => closure.serviceDate >= since);

/** Share of closures that matched, as a whole percentage; null when there are none. */
export function balancedShare(closures: readonly TripClosure[]): number | null {
  if (closures.length === 0) return null;
  const balanced = closures.filter((c) => c.status === 'balanced').length;
  return Math.round((balanced / closures.length) * 100);
}

/** Newest trip first; what waits for review is shown oldest first (the most urgent). */
export function sortClosures(closures: readonly TripClosure[], oldestFirst: boolean) {
  const sign = oldestFirst ? 1 : -1;
  return [...closures].sort(
    (a, b) =>
      sign * (a.serviceDate.localeCompare(b.serviceDate) || a.closedAt.localeCompare(b.closedAt)),
  );
}

/** The distinct drivers who closed trips, for the filter. */
export const closingDrivers = (closures: readonly TripClosure[]) =>
  [...new Set(closures.flatMap((c) => (c.closedBy ? [c.closedBy] : [])))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
