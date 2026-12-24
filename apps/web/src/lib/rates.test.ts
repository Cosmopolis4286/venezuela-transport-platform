import { describe, expect, it } from 'vitest';
import { convertUsd, daysSince, effectiveBrl, isStaleManualRate } from './rates';

describe('rates', () => {
  it('converts dollars and rounds to cents', () => {
    expect(convertUsd(10, '36.5000')).toBe('365.00');
    expect(convertUsd(10, '5.3333')).toBe('53.33');
    expect(convertUsd(10, '0')).toBeNull();
    expect(convertUsd(10, 'abc')).toBeNull();
  });

  it('counts whole days and never goes negative', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    expect(daysSince('2026-12-22T12:00:00Z', now)).toBe(2);
    expect(daysSince('2026-12-25T12:00:00Z', now)).toBe(0);
  });

  it('flags a hand-written rate after 30 days', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    expect(isStaleManualRate('2026-11-24T12:00:00Z', now)).toBe(true);
    expect(isStaleManualRate('2026-11-26T12:00:00Z', now)).toBe(false);
  });

  it('prefers the official reais rate and falls back to the manual one', () => {
    expect(effectiveBrl('5.4', '5.0')).toEqual({ unitsPerUsd: '5.4', source: 'official' });
    expect(effectiveBrl(null, '5.0')).toEqual({ unitsPerUsd: '5.0', source: 'manual' });
    expect(effectiveBrl(undefined, undefined)).toBeNull();
  });
});
