import { splitByPartner, type SplitRow } from './partner-split.js';

const row = (over: Partial<SplitRow>): SplitRow => ({
  currency: 'USD',
  seats: 1,
  gross: '10.00',
  commission: '1.00',
  earned: '9.00',
  plate: 'AB123CD',
  partnerName: 'José Rojas',
  ...over,
});

describe('splitByPartner', () => {
  it('adds up per partner and currency, ignoring case and spaces, and subtracts cancellations', () => {
    const result = splitByPartner([
      row({}),
      row({
        partnerName: ' josé  rojas ',
        plate: 'ZZ999ZZ',
        gross: '5.50',
        commission: '0.55',
        earned: '4.95',
      }),
      row({ gross: '-10.00', commission: '-1.00', earned: '-9.00' }),
      row({ partnerName: 'Ana Pérez', plate: 'XY111YY' }),
      row({ partnerName: null, plate: null, seats: 2 }),
      row({ currency: 'VES', gross: '100.00', commission: '10.00', earned: '90.00' }),
    ]);
    expect(result.map((r) => [r.partnerName, r.currency, r.entries, r.earned])).toEqual([
      ['Ana Pérez', 'USD', 1, '9.00'],
      ['José Rojas', 'USD', 3, '4.95'],
      ['José Rojas', 'VES', 1, '90.00'],
      [null, 'USD', 1, '9.00'],
    ]);
    expect(result[1]).toMatchObject({ plates: ['AB123CD', 'ZZ999ZZ'], gross: '5.50', seats: 3 });
    expect(result[3]).toMatchObject({ plates: [], seats: 2 });
  });
});
