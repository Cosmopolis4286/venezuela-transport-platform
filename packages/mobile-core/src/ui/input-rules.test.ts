import { describe, expect, it } from 'vitest';
import {
  defaultMaxLength,
  maskDate,
  maskTime,
  sanitizeDecimal,
  sanitizeDigits,
  sanitizePhone,
  sanitizerFor,
} from './input-rules';

describe('input rules', () => {
  it('keeps digits and one point in decimals', () => {
    expect(sanitizeDecimal('2,30')).toBe('2.30');
    expect(sanitizeDecimal('1.2.3')).toBe('1.23');
    expect(sanitizeDecimal('a1b-2')).toBe('12');
    expect(sanitizeDecimal('3.14159', 2)).toBe('3.14');
  });
  it('keeps digits only', () => {
    expect(sanitizeDigits('12a-3 4')).toBe('1234');
  });
  it('keeps phone characters and a leading plus', () => {
    expect(sanitizePhone('+58 (412) 123-4567x')).toBe('+58 (412) 123-4567');
    expect(sanitizePhone('4+12')).toBe('412');
  });
  it('formats dates while typing', () => {
    expect(maskDate('1990')).toBe('1990');
    expect(maskDate('199004')).toBe('1990-04');
    expect(maskDate('19900421')).toBe('1990-04-21');
    expect(maskDate('1990-04-2199')).toBe('1990-04-21');
    expect(maskDate('ab')).toBe('');
  });
  it('formats times while typing', () => {
    expect(maskTime('0')).toBe('0');
    expect(maskTime('063')).toBe('06:3');
    expect(maskTime('06:30')).toBe('06:30');
    expect(maskTime('063099')).toBe('06:30');
  });
  it('picks limits and sanitizers from the keyboard', () => {
    expect(defaultMaxLength({})).toBe(300);
    expect(defaultMaxLength({ keyboardType: 'email-address' })).toBe(254);
    expect(defaultMaxLength({ secureTextEntry: true })).toBe(128);
    expect(defaultMaxLength({ multiline: true })).toBe(2000);
    expect(defaultMaxLength({}, 'date')).toBe(10);
    expect(sanitizerFor({ keyboardType: 'default' })).toBeNull();
    expect(sanitizerFor({ keyboardType: 'decimal-pad' })).toBe(sanitizeDecimal);
  });
});
