import type { Currency, SettlementEntry } from '@vtp/shared-types';

export interface MonthSummary {
  currency: Currency;
  /** Paid bookings (cancellations and fees are not sales). */
  sales: number;
  gross: string;
  commission: string;
  earned: string;
}

const cents = (amount: string) => Math.round(Number(amount) * 100);
const money = (value: number) => (value / 100).toFixed(2);

/**
 * What the month's entries add up to, one row per currency (USD first, as the API lists them).
 * Cancellations are negative entries, so they already reduce the totals.
 */
export function summarizeMonth(entries: readonly SettlementEntry[]): MonthSummary[] {
  const rows = new Map<
    Currency,
    { sales: number; gross: number; commission: number; earned: number }
  >();
  for (const entry of entries) {
    const row = rows.get(entry.currency) ?? { sales: 0, gross: 0, commission: 0, earned: 0 };
    if (entry.kind === 'booking') row.sales += 1;
    row.gross += cents(entry.gross);
    row.commission += cents(entry.commission);
    row.earned += cents(entry.earned);
    rows.set(entry.currency, row);
  }
  return [...rows]
    .map(([currency, row]) => ({
      currency,
      sales: row.sales,
      gross: money(row.gross),
      commission: money(row.commission),
      earned: money(row.earned),
    }))
    .sort((a, b) => Number(b.currency === 'USD') - Number(a.currency === 'USD'));
}
