import { describe, expect, it } from 'vitest';
import { instructionKeyOf, PAYMENT_ACCOUNT_FIELDS, PAYMENT_INSTRUCTION_KEYS } from './payments.js';

describe('instructionKeyOf', () => {
  it('knows every label the payment accounts can produce, plus the reference lines', () => {
    const labels = [
      ...Object.values(PAYMENT_ACCOUNT_FIELDS).flatMap((fields) => fields.map((f) => f.label)),
      'RIF',
      'Memo',
      'Concepto o referencia',
    ];
    for (const label of labels) expect(instructionKeyOf(label), label).not.toBeNull();
  });

  it('uses every key at least once, and returns null for an unknown label', () => {
    const used = new Set(
      ['Banco', 'Teléfono', 'RIF o cédula', 'Cuenta', 'Titular', 'Chave PIX', 'Favorecido']
        .concat(['Red', 'Dirección', 'Memo', 'Concepto o referencia'])
        .map((label) => instructionKeyOf(label)),
    );
    expect([...used].sort()).toEqual([...PAYMENT_INSTRUCTION_KEYS].sort());
    expect(instructionKeyOf('Algo nuevo')).toBeNull();
  });
});
