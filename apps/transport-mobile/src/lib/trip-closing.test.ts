import { declaredCash, parseCash } from './trip-closing';

describe('trip closing amounts', () => {
  it('reads what the driver types', () => {
    expect(parseCash('12,5')).toBe('12.50');
    expect(parseCash(' 7 ')).toBe('7.00');
    expect(parseCash('')).toBe('0.00');
    expect(parseCash('1.234')).toBeNull();
    expect(parseCash('abc')).toBeNull();
    expect(parseCash('-3')).toBeNull();
  });

  it('declares only the currencies with cash, and refuses a bad amount', () => {
    expect(declaredCash({ USD: '28,75', VES: '' })).toEqual([{ currency: 'USD', amount: '28.75' }]);
    expect(declaredCash({ USD: '', VES: '' })).toEqual([]);
    expect(declaredCash({ USD: '5', VES: 'x' })).toBeNull();
  });
});
