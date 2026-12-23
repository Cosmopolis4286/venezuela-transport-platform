import type { Currency, PartnerEarnings } from '@vtp/shared-types';
import { fromScaled, toScaled } from '../payments/money.js';

/** One ledger entry with the unit that ran its trip (null: no unit or a ride). */
export interface SplitRow {
  currency: Currency;
  seats: number;
  gross: string;
  commission: string;
  earned: string;
  plate: string | null;
  partnerName: string | null;
}

/**
 * Adds up a month of entries per partner and currency (ADR-209). Partners are matched ignoring
 * case and extra spaces; units without a partner (and entries without a unit) go together under
 * `partnerName: null`. Cancellations are negative entries, so they subtract.
 */
export function splitByPartner(rows: SplitRow[]): PartnerEarnings[] {
  const groups = new Map<
    string,
    {
      name: string | null;
      plates: Set<string>;
      currency: Currency;
      entries: number;
      seats: number;
      gross: bigint;
      commission: bigint;
      earned: bigint;
    }
  >();
  for (const row of rows) {
    const name = row.partnerName?.trim().replace(/\s+/g, ' ') || null;
    const key = `${name?.toLowerCase() ?? ''}|${row.currency}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        name,
        plates: new Set(),
        currency: row.currency,
        entries: 0,
        seats: 0,
        gross: 0n,
        commission: 0n,
        earned: 0n,
      };
      groups.set(key, group);
    }
    if (name && row.plate) group.plates.add(row.plate);
    group.entries += 1;
    group.seats += row.seats;
    group.gross += toScaled(row.gross, 2);
    group.commission += toScaled(row.commission, 2);
    group.earned += toScaled(row.earned, 2);
  }
  return [...groups.values()]
    .map((g) => ({
      partnerName: g.name,
      plates: [...g.plates].sort(),
      currency: g.currency,
      entries: g.entries,
      seats: g.seats,
      gross: fromScaled(g.gross, 2),
      commission: fromScaled(g.commission, 2),
      earned: fromScaled(g.earned, 2),
    }))
    .sort(
      (a, b) =>
        Number(a.partnerName === null) - Number(b.partnerName === null) ||
        (a.partnerName ?? '').localeCompare(b.partnerName ?? '', 'es') ||
        a.currency.localeCompare(b.currency),
    );
}
