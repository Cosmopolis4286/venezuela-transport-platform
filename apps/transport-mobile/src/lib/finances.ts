import { formatMoney, type SettlementBalance } from '@vtp/shared-types';

/** What a balance means in plain words: who owes whom. */
export function balanceText(b: Pick<SettlementBalance, 'balance' | 'currency'>): {
  text: string;
  tone: 'success' | 'warning' | 'neutral';
} {
  const value = Number(b.balance);
  if (value > 0) {
    return { text: `VTP te debe ${formatMoney(b.balance, b.currency)}`, tone: 'success' };
  }
  if (value < 0) {
    return {
      text: `Debes a VTP ${formatMoney(String(Math.abs(value).toFixed(2)), b.currency)}`,
      tone: 'warning',
    };
  }
  return { text: 'Cuentas al día', tone: 'neutral' };
}
