import { describe, expect, it } from 'vitest';
import { LOCALES } from './locales.js';
import { TELEGRAM_MESSAGES } from './telegram-messages.js';

describe('telegram messages', () => {
  it('has the same texts in every language', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
        : [prefix];
    const spanish = keys(TELEGRAM_MESSAGES.es).sort();
    for (const locale of LOCALES) {
      expect(keys(TELEGRAM_MESSAGES[locale]).sort()).toEqual(spanish);
    }
  });

  it('keeps button texts short enough for Telegram and writes every function result', () => {
    for (const locale of LOCALES) {
      const m = TELEGRAM_MESSAGES[locale];
      for (const text of [
        ...Object.values(m.menu),
        m.passenger.moto,
        m.passenger.taxi,
        m.passenger.order,
        m.passenger.cancelRide,
        m.driver.pickup,
        m.driver.complete,
        m.driver.noShow,
        m.driver.release,
        m.driver.acceptButton,
      ]) {
        expect(text.length, `${locale}: ${text}`).toBeLessThanOrEqual(40);
      }
      expect(m.passenger.review('car', 'A', 'B', 'calle', 2, '$ 3').trim()).not.toBe('');
      expect(m.driver.request(1, 'taxi', 'A → B', null, 'calle', 1)).toContain('1.');
      expect(m.passenger.rated(5)).toContain('⭐⭐⭐⭐⭐');
    }
  });
});
