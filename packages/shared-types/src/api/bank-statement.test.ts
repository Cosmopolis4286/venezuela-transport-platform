import { describe, expect, it } from 'vitest';
import { amountsInLine, matchStatement } from './bank-statement.js';

const result = (candidates: Parameters<typeof matchStatement>[0], statement: string) =>
  Object.fromEntries(matchStatement(candidates, statement).map((r) => [r.id, r]));

describe('amountsInLine', () => {
  it('reads amounts the Venezuelan way and the other way', () => {
    expect(amountsInLine('Pago móvil Bs. 1.234,56')).toEqual([123456]);
    expect(amountsInLine('Pago móvil 1,234.56 VES')).toEqual([123456]);
    expect(amountsInLine('Recibido 250,5')).toEqual([25050]);
    expect(amountsInLine('Recibido 1.250')).toEqual([125000]);
    expect(amountsInLine('Monto 3500')).toEqual([350000]);
  });

  it('ignores dates, times and the number after Ref', () => {
    expect(amountsInLine('12/11/2026 08:45 Ref 5566 Bs. 3,50')).toEqual([350]);
  });

  it('ignores long plain digit strings (operation numbers)', () => {
    expect(amountsInLine('Ref 000123456789 monto 80,00')).toEqual([8000]);
  });
});

describe('matchStatement', () => {
  const statement = [
    '12/11/2026  PAGO MOVIL RECIBIDO  Ref 004455667788  Bs. 1.250,00',
    '12/11/2026  PAGO MOVIL RECIBIDO  Ref 9911223344    Bs. 900,00',
    '12/11/2026  COMISION  Ref 5566  Bs. 3,50',
  ].join('\n');

  it('matches the operation number and the amount', () => {
    const r = result([{ id: 'a', reference: '004455667788', amount: '1250.00' }], statement);
    expect(r.a).toMatchObject({ match: 'exact' });
  });

  it('matches when the payer typed only the last digits, ignoring leading zeros', () => {
    const r = result(
      [
        { id: 'a', reference: '67788', amount: '1250.00' },
        { id: 'b', reference: '4455667788', amount: '1250' },
      ],
      statement,
    );
    expect(r.a).toMatchObject({ match: 'exact' });
    expect(r.b).toMatchObject({ match: 'exact' });
  });

  it('flags a different amount and shows what the line says', () => {
    const r = result([{ id: 'a', reference: '9911223344', amount: '950.00' }], statement);
    expect(r.a).toEqual({ id: 'a', match: 'amount_differs', lineAmounts: ['900.00'] });
  });

  it('finds nothing when the number is not on any line', () => {
    const r = result([{ id: 'a', reference: '123456789', amount: '10.00' }], statement);
    expect(r.a).toMatchObject({ match: 'none' });
  });

  it('refuses references too short to trust', () => {
    const r = result([{ id: 'a', reference: '566', amount: '3.50' }], statement);
    expect(r.a).toMatchObject({ match: 'none' });
  });

  it('handles an empty statement', () => {
    const r = result([{ id: 'a', reference: '004455667788', amount: '1250.00' }], '');
    expect(r.a).toMatchObject({ match: 'none' });
  });
});
