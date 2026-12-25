import type { SettlementEntry } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { summarizeMonth } from './settlement';

const entry = (extra: Partial<SettlementEntry>): SettlementEntry =>
  ({
    kind: 'booking',
    currency: 'USD',
    gross: '10.00',
    commission: '0.10',
    earned: '9.90',
    ...extra,
  }) as SettlementEntry;

describe('summarizeMonth', () => {
  it('adds per currency without float drift, USD first', () => {
    const rows = summarizeMonth([
      entry({ currency: 'VES', gross: '1000.00', commission: '10.00', earned: '990.00' }),
      entry({ gross: '0.10', commission: '0.01', earned: '0.09' }),
      entry({ gross: '0.20', commission: '0.02', earned: '0.18' }),
    ]);
    expect(rows.map((r) => r.currency)).toEqual(['USD', 'VES']);
    expect(rows[0]).toMatchObject({ sales: 2, gross: '0.30', commission: '0.03', earned: '0.27' });
    expect(rows[1]).toMatchObject({ sales: 1, earned: '990.00' });
  });

  it('subtracts cancellations and does not count them as sales', () => {
    const [usd] = summarizeMonth([
      entry({}),
      entry({ kind: 'cancellation', gross: '-4.00', commission: '-0.04', earned: '-3.96' }),
    ]);
    expect(usd).toMatchObject({ sales: 1, gross: '6.00', earned: '5.94' });
  });

  it('is empty without entries', () => {
    expect(summarizeMonth([])).toEqual([]);
  });
});
