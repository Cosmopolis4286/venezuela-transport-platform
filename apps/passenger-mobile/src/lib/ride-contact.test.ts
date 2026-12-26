import { contactPhoneOk, mustAskPhone, phoneLooksValid } from './ride-contact';

describe('ride contact phone', () => {
  it('accepts Venezuelan numbers written in common ways', () => {
    for (const text of ['0414-1234567', '0414 123 4567', '+58 414 1234567', '(0414) 123-4567']) {
      expect(phoneLooksValid(text)).toBe(true);
    }
  });
  it('refuses short, long or lettered text', () => {
    for (const text of ['12', 'abc', '0414-123', '04141234567890123', '']) {
      expect(phoneLooksValid(text)).toBe(false);
    }
  });
  it('asks for the phone unless the account has a verified one', () => {
    expect(mustAskPhone(null)).toBe(true);
    expect(mustAskPhone({ phoneVerified: false })).toBe(true);
    expect(mustAskPhone({ phoneVerified: true })).toBe(false);
  });
  it('requires a phone only when asked, and a valid one if written', () => {
    expect(contactPhoneOk('', true)).toBe(false);
    expect(contactPhoneOk('', false)).toBe(true);
    expect(contactPhoneOk('12', false)).toBe(false);
    expect(contactPhoneOk('0414-1234567', true)).toBe(true);
  });
});
