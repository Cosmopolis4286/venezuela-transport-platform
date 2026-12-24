import { describe, expect, it } from 'vitest';
import { checkRif, normalizeRif, rifCheckDigit } from './rif.js';

describe('normalizeRif', () => {
  it('accepts any case, with or without dashes and spaces', () => {
    expect(normalizeRif('j123456789')).toBe('J-12345678-9');
    expect(normalizeRif(' J-12345678-9 ')).toBe('J-12345678-9');
    expect(normalizeRif('g 20000003 0')).toBe('G-20000003-0');
  });
  it('rejects what is not a RIF', () => {
    expect(normalizeRif('X-12345678-9')).toBeNull();
    expect(normalizeRif('J-1234567-9')).toBeNull();
    expect(normalizeRif('')).toBeNull();
  });
});

describe('rifCheckDigit', () => {
  it('is one digit that follows the formula', () => {
    // J=3: 3*4 + 1*3 + 2*2 + 3*7 + 4*6 + 5*5 + 6*4 + 7*3 + 8*2 = 12+3+4+21+24+25+24+21+16 = 150
    // 150 % 11 = 7 → 11 - 7 = 4
    expect(rifCheckDigit('J', '12345678')).toBe(4);
    expect(rifCheckDigit('X', '12345678')).toBeNull();
    expect(rifCheckDigit('J', '1234')).toBeNull();
  });
  it('turns 10 and 11 into 0', () => {
    for (let n = 0; n < 2000; n += 1) {
      const digit = rifCheckDigit('V', String(n).padStart(8, '0'));
      expect(digit).toBeGreaterThanOrEqual(0);
      expect(digit).toBeLessThanOrEqual(9);
    }
  });
});

describe('checkRif', () => {
  it('tells what state the typed RIF is in', () => {
    expect(checkRif('').state).toBe('empty');
    expect(checkRif('J-123').state).toBe('incomplete');
    expect(checkRif('J-12345678-4')).toEqual({ state: 'ok', rif: 'J-12345678-4' });
    expect(checkRif('J-12345678-9')).toEqual({
      state: 'check_mismatch',
      rif: 'J-12345678-9',
      expected: 4,
    });
  });
});
