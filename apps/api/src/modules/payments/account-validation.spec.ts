import { paymentAccountProblem } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';

const pagoMovil = {
  bank: '0102 – Banco de Venezuela',
  phone: '0414-1234567',
  document: 'V-12345678',
};

describe('paymentAccountProblem', () => {
  it('accepts well-formed accounts', () => {
    expect(paymentAccountProblem('pago_movil', pagoMovil)).toBeNull();
    expect(
      paymentAccountProblem('pago_movil', { ...pagoMovil, document: 'J-12345678-9' }),
    ).toBeNull();
    expect(
      paymentAccountProblem('bank_transfer', {
        bank: '0105 – Mercantil',
        account: '01050123456789012345',
        holder: 'Transportes Casacoima C.A.',
        document: 'J-30111222-3',
      }),
    ).toBeNull();
    expect(paymentAccountProblem('pix', { key: 'a@b.com', holder: 'Ana' })).toBeNull();
    expect(
      paymentAccountProblem('usdt', { network: 'TRON (TRC-20)', address: 'TXYZ123' }),
    ).toBeNull();
  });

  it('names the field that is missing or too long', () => {
    expect(paymentAccountProblem('pago_movil', { bank: 'x' })).toContain('Teléfono');
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, bank: 'x'.repeat(121) })).toContain(
      '120',
    );
    expect(paymentAccountProblem('pix', { key: 'a', holder: 'b', extra: 'c' })).toContain(
      'desconocidos',
    );
  });

  it('checks the formats people mistype', () => {
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, phone: '123' })).toContain(
      'teléfono',
    );
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, phone: '0214-1234567' })).toContain(
      '04',
    );
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, document: 'hola' })).toContain(
      'RIF',
    );
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, bank: 'a\nb' })).toContain('saltos');
    expect(
      paymentAccountProblem('bank_transfer', {
        bank: 'x',
        account: '123',
        holder: 'x',
        document: 'V-1',
      }),
    ).toContain('20 dígitos');
    expect(paymentAccountProblem('usdt', { network: 'TRON', address: 'T 123' })).toContain(
      'dirección',
    );
  });
});
