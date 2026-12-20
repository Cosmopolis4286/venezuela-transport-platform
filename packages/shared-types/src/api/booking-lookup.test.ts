import { describe, expect, it } from 'vitest';
import { parseLookupCode, parseLookupDocument } from './bookings.js';

describe('public booking lookup inputs', () => {
  it('normalizes a booking code however it is typed', () => {
    for (const input of ['VTP-7K3QXA', 'vtp-7k3qxa', ' VTP 7K3QXA ', 'vtp7k3qxa', '7k3qxa']) {
      expect(parseLookupCode(input)).toBe('VTP-7K3QXA');
    }
  });

  it('rejects what cannot be a booking code', () => {
    for (const input of ['', 'VTP-', 'VTP-7K3Q', 'VTP-7K3QXAB', 'VTP-7K3Q!A', "x'; drop"]) {
      expect(parseLookupCode(input)).toBeNull();
    }
  });

  it('accepts ID numbers with or without letter, dots and passports', () => {
    expect(parseLookupDocument('V-12.345.678')).toBe('V12345678');
    expect(parseLookupDocument('12345678')).toBe('12345678');
    expect(parseLookupDocument('ab123456')).toBe('AB123456');
  });

  it('rejects documents that are too short, too long or have symbols', () => {
    for (const input of ['', '1234', '1'.repeat(15), '12345678; --', '12345678%']) {
      expect(parseLookupDocument(input)).toBeNull();
    }
  });
});
