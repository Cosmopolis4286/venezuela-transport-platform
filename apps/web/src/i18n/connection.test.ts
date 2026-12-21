import { describe, expect, it } from 'vitest';
import { connectionText, segmentOf } from './connection';

describe('connection texts', () => {
  it('picks the language of the URL and defaults to Spanish', () => {
    expect(segmentOf('/en/reserva/abc')).toBe('en');
    expect(segmentOf('/pt-BR')).toBe('pt-br');
    expect(segmentOf('/portal/bookings/abc')).toBe('es');
    expect(connectionText('en').retry).toBe('Try again');
    expect(connectionText('xx').retry).toBe('Intentar de nuevo');
  });

  it('has every text in the three languages', () => {
    for (const segment of ['es', 'en', 'pt-br']) {
      for (const value of Object.values(connectionText(segment))) expect(value).not.toBe('');
    }
  });
});
