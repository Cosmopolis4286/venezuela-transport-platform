import { discrepanciesOf } from './trip-closures.service.js';

describe('discrepanciesOf', () => {
  const usd = (amount: string) => ({ currency: 'USD' as const, amount });
  const ves = (amount: string) => ({ currency: 'VES' as const, amount });

  it('is empty when the cash matches and nothing was left unboarded', () => {
    expect(discrepanciesOf([usd('28.75')], [usd('28.75')], 0)).toEqual([]);
    expect(discrepanciesOf([], [], 0)).toEqual([]);
  });

  it('tells apart missing and extra cash, per currency', () => {
    expect(
      discrepanciesOf([usd('30.00'), ves('100.00')], [usd('25.50'), ves('120.00')], 0),
    ).toEqual([
      { kind: 'cash_short', currency: 'USD', amount: '4.50', count: null },
      { kind: 'cash_over', currency: 'VES', amount: '20.00', count: null },
    ]);
  });

  it('flags cash declared with nothing expected (cash taken without a record)', () => {
    expect(discrepanciesOf([], [usd('10.00')], 0)).toEqual([
      { kind: 'cash_over', currency: 'USD', amount: '10.00', count: null },
    ]);
  });

  it('counts cash reservations nobody boarded', () => {
    expect(discrepanciesOf([], [], 2)).toEqual([
      { kind: 'unboarded_cash_bookings', currency: null, amount: null, count: 2 },
    ]);
  });
});
