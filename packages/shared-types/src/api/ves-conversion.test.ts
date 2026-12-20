import { describe, expect, it } from 'vitest';
import { toUsd, toVes } from './ves-conversion.js';

describe('bolívar conversion', () => {
  const rate = { unitsPerUsd: '483.9500', date: '2026-12-19' };
  it('converts dollars at the BCV rate, rounded to centimos', () => {
    expect(toVes('1.15', 'USD', rate)).toBe('556.54');
    expect(toVes('10.00', 'USD', rate)).toBe('4839.50');
  });
  it('returns bolívar amounts as they are and null without a rate', () => {
    expect(toVes('100.00', 'VES', null)).toBe('100.00');
    expect(toVes('1.15', 'USD', null)).toBeNull();
  });
  it('gives the dollar hint for a bolívar fare', () => {
    expect(toUsd('483.95', 'VES', rate)).toBe('1.00');
    expect(toUsd('5.00', 'USD', rate)).toBe('5.00');
    expect(toUsd('5.00', 'VES', null)).toBeNull();
  });
});
