import { describe, expect, it } from 'vitest';
import { formatPercent, parsePercent, proposalDate, proposalRoutes } from './proposals.js';

describe('proposal helpers', () => {
  it('reads percentages with a comma or a percent sign', () => {
    expect(parsePercent('8')).toBe(8);
    expect(parsePercent(' 7,5 % ')).toBe(7.5);
    expect(parsePercent('100')).toBe(100);
    expect(parsePercent('101')).toBeNull();
    expect(parsePercent('-1')).toBeNull();
    expect(parsePercent('abc')).toBeNull();
    expect(parsePercent('')).toBeNull();
  });

  it('writes percentages the Spanish way', () => {
    expect(formatPercent('8')).toBe('8 %');
    expect(formatPercent('7.5')).toBe('7,5 %');
    expect(formatPercent('')).toBeNull();
  });

  it('lists the routes one per line', () => {
    expect(proposalRoutes('San Félix → Tucupita\n\n  El Triunfo → Tucupita  \n')).toEqual([
      'San Félix → Tucupita',
      'El Triunfo → Tucupita',
    ]);
    expect(proposalRoutes('')).toEqual([]);
  });

  it('writes a date as it was typed, without time zone shifts', () => {
    expect(proposalDate('2027-01-15')).toBe('15 de enero de 2027');
    expect(proposalDate('2027-12-01')).toBe('1 de diciembre de 2027');
    expect(proposalDate(null)).toBeNull();
    expect(proposalDate('15/01/2027')).toBeNull();
  });
});
