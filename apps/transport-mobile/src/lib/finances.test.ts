import { balanceText } from './finances';

describe('balanceText', () => {
  it('says who owes whom', () => {
    expect(balanceText({ balance: '120.50', currency: 'USD' }).text).toContain('VTP te debe');
    const owes = balanceText({ balance: '-15.00', currency: 'USD' });
    expect(owes.text).toContain('Debes a VTP');
    expect(owes.text).not.toContain('-');
    expect(owes.tone).toBe('warning');
    expect(balanceText({ balance: '0.00', currency: 'VES' }).tone).toBe('neutral');
  });

  it('speaks the language asked for', () => {
    expect(balanceText({ balance: '120.50', currency: 'USD' }, 'en').text).toContain('owes you');
    expect(balanceText({ balance: '-15.00', currency: 'USD' }, 'pt-BR').text).toContain(
      'Você deve à VTP',
    );
  });
});
