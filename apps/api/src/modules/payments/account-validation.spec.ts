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
    expect(paymentAccountProblem('pix', { key: 'a@b.com', holder: 'Ana Silva' })).toBeNull();
    expect(
      paymentAccountProblem('usdt', {
        network: 'TRON (TRC-20)',
        address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
      }),
    ).toBeNull();
  });

  it('names the field that is missing or too long', () => {
    expect(paymentAccountProblem('pago_movil', { bank: 'x' })).toContain('Teléfono');
    expect(paymentAccountProblem('pago_movil', { ...pagoMovil, bank: 'x'.repeat(121) })).toContain(
      '120',
    );
    expect(paymentAccountProblem('pix', { key: 'a', holder: 'bbb', extra: 'c' })).toContain(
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
        bank: '0105 – Mercantil',
        account: '123',
        holder: 'Casacoima',
        document: 'V-1',
      }),
    ).toContain('20 dígitos');
    expect(paymentAccountProblem('usdt', { network: 'TRON', address: 'T 123' })).toContain(
      'dirección',
    );
  });

  it('checks the bank code, the holder, the PIX key and the USDT address by network', () => {
    expect(
      paymentAccountProblem('pago_movil', { ...pagoMovil, bank: 'Banco de Venezuela' }),
    ).toContain('código');
    const transfer = {
      bank: '0105 – Mercantil',
      account: '01050123456789012345',
      holder: 'Transportes Casacoima C.A.',
      document: 'J-30111222-3',
    };
    expect(
      paymentAccountProblem('bank_transfer', { ...transfer, account: '01020123456789012345' }),
    ).toContain('código del banco');
    expect(paymentAccountProblem('bank_transfer', { ...transfer, holder: '12' })).toContain(
      'titular',
    );
    for (const key of [
      '123.456.789-09',
      '12.345.678/0001-95',
      '+55 11 91234-5678',
      'ana@mail.com',
    ]) {
      expect(paymentAccountProblem('pix', { key, holder: 'Ana Silva' })).toBeNull();
    }
    expect(paymentAccountProblem('pix', { key: '12345', holder: 'Ana Silva' })).toContain('PIX');
    const evm = '0x52908400098527886E0F7030069857D2E4169EE7';
    expect(
      paymentAccountProblem('usdt', { network: 'Ethereum (ERC-20)', address: evm }),
    ).toBeNull();
    expect(
      paymentAccountProblem('usdt', {
        network: 'BSC (BEP-20)',
        address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
      }),
    ).toContain('0x');
    expect(paymentAccountProblem('usdt', { network: 'TRON', address: 'T123' })).toContain('TRON');
    expect(paymentAccountProblem('usdt', { network: 'Solana', address: 'abc' })).toContain(
      'completa',
    );
  });
});
