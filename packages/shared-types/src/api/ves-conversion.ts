/**
 * Showing bolívares next to dollars (web checkout): the same BCV rate the API converts payments
 * with, so what is shown is what is charged, within a centimo. Integer math, no float drift.
 */

/** The BCV rate in force, as the checkout pages carry it. */
export interface VesRate {
  /** Bolívares per US dollar, up to four decimals. */
  unitsPerUsd: string;
  /** The day it applies from (`YYYY-MM-DD`). */
  date: string;
}

const scale = (value: string, places: number): bigint => {
  const [whole = '0', fraction = ''] = value.split('.');
  return (
    BigInt(whole || '0') * 10n ** BigInt(places) +
    BigInt(fraction.padEnd(places, '0').slice(0, places) || '0')
  );
};

/**
 * The amount in bolívares at the BCV rate, rounded to centimos, as a decimal string; null without a
 * rate. A bolívar amount is returned as it is.
 */
export function toVes(
  amount: string,
  currency: 'USD' | 'VES',
  rate: VesRate | null,
): string | null {
  if (currency === 'VES') return amount;
  if (!rate) return null;
  // cents × rate (4 places) → centimos, rounded half up.
  const product = scale(amount, 2) * scale(rate.unitsPerUsd, 4);
  const centimos = (product + 5_000n) / 10_000n;
  return `${centimos / 100n}.${(centimos % 100n).toString().padStart(2, '0')}`;
}

/** The amount in dollars for a bolívar fare (a hint next to it); null without a rate. */
export function toUsd(
  amount: string,
  currency: 'USD' | 'VES',
  rate: VesRate | null,
): string | null {
  if (currency === 'USD') return amount;
  if (!rate || Number(rate.unitsPerUsd) <= 0) return null;
  const cents =
    (scale(amount, 2) * 10_000n + scale(rate.unitsPerUsd, 4) / 2n) / scale(rate.unitsPerUsd, 4);
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}
