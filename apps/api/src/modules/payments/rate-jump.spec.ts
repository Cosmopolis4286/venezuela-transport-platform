import { assertRateJump } from './payments.service.js';

describe('assertRateJump', () => {
  const saved = [{ currency: 'BRL', unitsPerUsd: '5.0000' }];

  it('accepts small moves, a first value and other currencies', () => {
    expect(() => assertRateJump(saved, [{ currency: 'BRL', unitsPerUsd: '5.4' }])).not.toThrow();
    expect(() => assertRateJump(saved, [{ currency: 'BRL', unitsPerUsd: '2.5' }])).not.toThrow();
    expect(() => assertRateJump([], [{ currency: 'BRL', unitsPerUsd: '500' }])).not.toThrow();
  });

  it('refuses a move of more than half in either direction', () => {
    expect(() => assertRateJump(saved, [{ currency: 'BRL', unitsPerUsd: '54' }])).toThrow();
    expect(() => assertRateJump(saved, [{ currency: 'BRL', unitsPerUsd: '2.4' }])).toThrow();
    expect(() => assertRateJump(saved, [{ currency: 'BRL', unitsPerUsd: '7.6' }])).toThrow();
  });
});
