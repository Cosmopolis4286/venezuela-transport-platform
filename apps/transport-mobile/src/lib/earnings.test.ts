import { balanceTotals, debtUse, maskAccount, missingForPayout, nextPayoutDay } from './earnings';

// 2026-12-29 is a Tuesday. Venezuela is UTC−4.
const at = (iso: string) => Date.parse(iso);

describe('nextPayoutDay', () => {
  it('is the next Monday from any other day', () => {
    expect(nextPayoutDay(at('2026-12-29T15:00:00-04:00'))).toBe('2027-01-04'); // Tuesday
    expect(nextPayoutDay(at('2027-01-03T20:00:00-04:00'))).toBe('2027-01-04'); // Sunday
  });
  it('is today on Monday before 9:00, the next Monday after it', () => {
    expect(nextPayoutDay(at('2027-01-04T08:59:00-04:00'))).toBe('2027-01-04');
    expect(nextPayoutDay(at('2027-01-04T09:00:00-04:00'))).toBe('2027-01-11');
  });
  it('uses the Venezuelan calendar, not UTC', () => {
    // 01:00 UTC on Tuesday is still Monday evening in Venezuela.
    expect(nextPayoutDay(at('2027-01-05T01:00:00Z'))).toBe('2027-01-11');
  });
});

describe('balanceTotals', () => {
  it('adds positives and debts apart, per currency', () => {
    expect(
      balanceTotals([
        { currency: 'USD', balance: '10.50' },
        { currency: 'USD', balance: '-3.00' },
        { currency: 'VES', balance: '120.00' },
      ]),
    ).toEqual({ USD: { toCollect: 10.5, owed: 3 }, VES: { toCollect: 120, owed: 0 } });
  });
});

describe('missingForPayout', () => {
  it('says what is left to the minimum, never when there is nothing or enough', () => {
    expect(missingForPayout(3.5, 'USD')).toBeCloseTo(1.5);
    expect(missingForPayout(0, 'USD')).toBe(0);
    expect(missingForPayout(5, 'USD')).toBe(0);
    expect(missingForPayout(150, 'VES')).toBe(50);
  });
});

describe('debtUse', () => {
  it('measures the debt against the limit', () => {
    expect(debtUse(5, '20.00')).toEqual({ share: 0.25, left: 15 });
    expect(debtUse(25, '20.00')).toEqual({ share: 1, left: 0 });
  });
});

describe('maskAccount', () => {
  it('hides all but the last four, and shortens wallets', () => {
    expect(maskAccount('04141234567')).toBe('•••• 4567');
    expect(maskAccount('TXyzAbCdEfGhIjKlMnOpQrStUv9aBc')).toBe('TXyz…9aBc');
  });
});
