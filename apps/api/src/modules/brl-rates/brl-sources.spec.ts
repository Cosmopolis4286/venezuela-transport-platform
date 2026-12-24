import { describe, expect, it } from 'vitest';
import { parseFrankfurter, parsePtax } from './brl-sources.js';

describe('BRL rate sources', () => {
  it("takes PTAX's newest quotation (its selling rate), whatever the order", () => {
    const body = {
      value: [
        { cotacaoVenda: 5.4001, dataHoraCotacao: '2026-12-22 10:08:21.526' },
        { cotacaoVenda: 5.4512, dataHoraCotacao: '2026-12-22 13:06:02.113' },
        { cotacaoVenda: 5.3998, dataHoraCotacao: '2026-12-21 13:05:00.000' },
      ],
    };
    expect(parsePtax(body)).toEqual({ date: '2026-12-22', unitsPerUsd: '5.451200' });
  });

  it('refuses a PTAX answer without a usable quotation', () => {
    expect(() => parsePtax({ value: [] })).toThrow(/no quotation/);
    expect(() => parsePtax({})).toThrow(/no "value"/);
    expect(() =>
      parsePtax({ value: [{ cotacaoVenda: 0, dataHoraCotacao: '2026-12-22 10:00:00.000' }] }),
    ).toThrow(/no quotation/);
    expect(() => parsePtax({ value: [{ cotacaoVenda: 5.4, dataHoraCotacao: 'ayer' }] })).toThrow(
      /no quotation/,
    );
  });

  it("reads Frankfurter's USD→BRL answer", () => {
    expect(
      parseFrankfurter({ amount: 1, base: 'USD', date: '2026-12-22', rates: { BRL: 5.4321 } }),
    ).toEqual({ date: '2026-12-22', unitsPerUsd: '5.432100' });
    expect(() => parseFrankfurter({ date: '2026-12-22', rates: {} })).toThrow(/no BRL/);
    expect(() => parseFrankfurter({ date: 'hoy', rates: { BRL: 5.4 } })).toThrow(/no date/);
    expect(() => parseFrankfurter(null)).toThrow(/no BRL/);
  });
});
