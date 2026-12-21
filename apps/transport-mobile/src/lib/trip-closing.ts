import type { CashAmount, Currency } from '@vtp/shared-types';

/** One typed amount: `12,5` and `12.50` are fine; empty is zero; anything else is invalid. */
export function parseCash(text: string): string | null {
  const value = text.trim().replace(',', '.');
  if (value === '') return '0.00';
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, cents = ''] = value.split('.');
  return `${Number(whole)}.${cents.padEnd(2, '0')}`;
}

/** What the driver declares, per currency; null when an amount is not valid. Zero is left out. */
export function declaredCash(typed: Record<Currency, string>): CashAmount[] | null {
  const out: CashAmount[] = [];
  for (const currency of ['USD', 'VES'] as const) {
    const amount = parseCash(typed[currency]);
    if (amount === null) return null;
    if (amount !== '0.00') out.push({ currency, amount });
  }
  return out;
}
