import { describe, expect, it } from 'vitest';
import { aboveOfficial, fareInUsd, stretchKey } from './official-fares.js';

describe('official fares', () => {
  it('turns a fare into US$', () => {
    expect(fareInUsd('2.30', 'USD', null)).toBe('2.30');
    expect(fareInUsd('2.3', 'USD', null)).toBe('2.30');
    // 840 Bs. at 365.000000 Bs. per US$ = 2.30
    expect(fareInUsd('839.50', 'VES', '365.000000')).toBe('2.30');
    expect(fareInUsd('100', 'VES', '36.5')).toBe('2.74');
    expect(fareInUsd('100', 'VES', null)).toBeNull();
    expect(fareInUsd('100', 'VES', '0')).toBeNull();
  });

  it('flags only fares above the official one, past a cent of rounding', () => {
    expect(aboveOfficial('3.00', '2.30')).toBe(true);
    expect(aboveOfficial('2.30', '2.30')).toBe(false);
    expect(aboveOfficial('2.31', '2.30')).toBe(false);
    expect(aboveOfficial('2.32', '2.30')).toBe(true);
    expect(aboveOfficial(null, '2.30')).toBe(false);
  });

  it('shares one key between both directions of a stretch', () => {
    expect(stretchKey('b', 'a')).toEqual(['a', 'b']);
    expect(stretchKey('a', 'b')).toEqual(['a', 'b']);
  });
});
