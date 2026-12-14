import { describe, expect, it } from 'vitest';
import { inputDefaults } from './input-limits';

describe('inputDefaults', () => {
  it('bounds text, email and password but not numbers', () => {
    expect(inputDefaults({}).maxLength).toBe(300);
    expect(inputDefaults({ type: 'email' }).maxLength).toBe(254);
    expect(inputDefaults({ type: 'password' }).maxLength).toBe(128);
    expect(inputDefaults({ type: 'number' }).maxLength).toBeUndefined();
  });
  it('keeps what the caller set', () => {
    expect(inputDefaults({ maxLength: 20 }).maxLength).toBeUndefined();
    expect(inputDefaults({ type: 'date', min: '2026-01-01' }).min).toBeUndefined();
    expect(inputDefaults({ inputMode: 'decimal', pattern: '\\d+' }).pattern).toBeUndefined();
  });
  it('limits decimals to digits with a point', () => {
    const d = inputDefaults({ inputMode: 'decimal' });
    const re = new RegExp(`^(?:${d.pattern})$`);
    expect(re.test('2.30')).toBe(true);
    expect(re.test('2,30')).toBe(false);
    expect(re.test('-2')).toBe(false);
    expect(re.test('abc')).toBe(false);
    expect(d.maxLength).toBe(20);
  });
  it('checks phone numbers', () => {
    const re = new RegExp(`^(?:${inputDefaults({ type: 'tel' }).pattern})$`);
    expect(re.test('+58 412 1234567')).toBe(true);
    expect(re.test('0412-1234567')).toBe(true);
    expect(re.test('abc')).toBe(false);
    expect(re.test('123')).toBe(false);
  });
  it('bounds dates', () => {
    expect(inputDefaults({ type: 'date' })).toMatchObject({ min: '2020-01-01', max: '2100-12-31' });
    expect(inputDefaults({ type: 'datetime-local' }).max).toBe('2100-12-31T23:59');
  });
});
