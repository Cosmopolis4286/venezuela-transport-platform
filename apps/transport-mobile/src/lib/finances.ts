import {
  DEFAULT_LOCALE,
  formatMoney,
  type Locale,
  type SettlementBalance,
} from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** What a balance means in plain words: who owes whom. */
export function balanceText(
  b: Pick<SettlementBalance, 'balance' | 'currency'>,
  locale: Locale = DEFAULT_LOCALE,
): {
  text: string;
  tone: 'success' | 'warning' | 'neutral';
} {
  const t = MESSAGES[locale].finances;
  const value = Number(b.balance);
  if (value > 0) {
    return { text: t.vtpOwes(formatMoney(b.balance, b.currency, locale)), tone: 'success' };
  }
  if (value < 0) {
    return {
      text: t.youOwe(formatMoney(String(Math.abs(value).toFixed(2)), b.currency, locale)),
      tone: 'warning',
    };
  }
  return { text: t.settled, tone: 'neutral' };
}
