import { describe, expect, it } from 'vitest';
import { parsePrice } from './telegram-bot.js';
import { parseDocument, parsePersonName } from './telegram-bus.js';

describe('Telegram text parsers', () => {
  it('reads prices, in dollars unless bolívares are said', () => {
    expect(parsePrice('3')).toEqual({ amount: '3.00', currency: 'USD' });
    expect(parsePrice('2,5')).toEqual({ amount: '2.50', currency: 'USD' });
    expect(parsePrice('$4')).toEqual({ amount: '4.00', currency: 'USD' });
    expect(parsePrice('150 bs')).toEqual({ amount: '150.00', currency: 'VES' });
    expect(parsePrice('0')).toBeNull();
    expect(parsePrice('gratis')).toBeNull();
    expect(parsePrice('-3')).toBeNull();
  });

  it('reads identity documents', () => {
    expect(parseDocument('V-12345678')).toEqual({ documentType: 'V', documentNumber: '12345678' });
    expect(parseDocument('e 1234567')).toEqual({ documentType: 'E', documentNumber: '1234567' });
    expect(parseDocument('P AB123456')).toEqual({ documentType: 'P', documentNumber: 'AB123456' });
    expect(parseDocument('V-12')).toBeNull();
    expect(parseDocument('12345678')).toBeNull();
  });

  it('needs a first and a last name', () => {
    expect(parsePersonName('María  Pérez de Soto')).toEqual({
      firstName: 'María',
      lastName: 'Pérez de Soto',
    });
    expect(parsePersonName('María')).toBeNull();
    expect(parsePersonName('Ma1 Pérez')).toBeNull();
  });
});
