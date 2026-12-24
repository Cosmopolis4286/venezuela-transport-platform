import type { RateCurrency } from '@vtp/shared-types';

interface RateRow {
  currency: RateCurrency;
  unitsPerUsd: string;
}

/**
 * The rates a payment is worked out with: bolívars always at the BCV's official rate (ADR-048),
 * reais at the official PTAX rate when there is a recent one (ADR-227) and otherwise at the rate
 * typed by hand, if any. A currency with neither is simply not offered.
 */
export function withOfficialRates(
  handSet: RateRow[],
  official: { bcv: string | null; brl: string | null },
): RateRow[] {
  const kept = handSet.filter(
    (r) => r.currency !== 'VES' && !(r.currency === 'BRL' && official.brl),
  );
  return [
    ...kept,
    ...(official.brl ? [{ currency: 'BRL' as const, unitsPerUsd: official.brl }] : []),
    ...(official.bcv ? [{ currency: 'VES' as const, unitsPerUsd: official.bcv }] : []),
  ];
}
