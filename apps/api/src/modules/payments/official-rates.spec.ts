import { describe, expect, it } from 'vitest';
import { withOfficialRates } from './official-rates.js';

const typed = [
  { currency: 'BRL' as const, unitsPerUsd: '5.4000' },
  { currency: 'VES' as const, unitsPerUsd: '1.0000' },
];

describe('withOfficialRates', () => {
  it('uses the official real rate over the typed one, and the BCV over any bolívar rate', () => {
    expect(withOfficialRates(typed, { bcv: '36.500000', brl: '5.450000' })).toEqual([
      { currency: 'BRL', unitsPerUsd: '5.450000' },
      { currency: 'VES', unitsPerUsd: '36.500000' },
    ]);
  });

  it('falls back to the typed real rate when there is no recent official one', () => {
    expect(withOfficialRates(typed, { bcv: '36.500000', brl: null })).toEqual([
      { currency: 'BRL', unitsPerUsd: '5.4000' },
      { currency: 'VES', unitsPerUsd: '36.500000' },
    ]);
  });

  it('offers nothing in a currency with no rate at all', () => {
    expect(withOfficialRates([], { bcv: null, brl: null })).toEqual([]);
    expect(withOfficialRates(typed, { bcv: null, brl: null })).toEqual([
      { currency: 'BRL', unitsPerUsd: '5.4000' },
    ]);
  });
});
