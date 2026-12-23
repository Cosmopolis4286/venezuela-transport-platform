import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashRecoveryCode,
  toBase32,
  verifyTotpCode,
} from './mfa-crypto.js';

describe('MFA cryptographic primitives', () => {
  it('matches the RFC 6238 SHA-1 test vector at 59 seconds', () => {
    const secret = Buffer.from('12345678901234567890', 'ascii');
    expect(generateTotpCode(secret, 59_000)).toBe('287082');
  });

  it('accepts the current code and one adjacent 30-second step only', () => {
    const secret = Buffer.from('12345678901234567890', 'ascii');
    const now = 1_700_000_000_000;
    const current = generateTotpCode(secret, now);
    expect(verifyTotpCode(secret, current, now)).toBe(true);
    expect(verifyTotpCode(secret, generateTotpCode(secret, now + 60_000), now)).toBe(false);
    expect(verifyTotpCode(secret, 'abcdef', now)).toBe(false);
  });

  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const key = Buffer.alloc(32, 7);
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, key);
    expect(encrypted).toMatch(/^v1\./);
    expect(decryptTotpSecret(encrypted, key)).toEqual(secret);
    expect(() => decryptTotpSecret(encrypted, Buffer.alloc(32, 8))).toThrow();
    const parts = encrypted.split('.');
    parts[2] = Buffer.alloc(16, 0).toString('base64url');
    expect(() => decryptTotpSecret(parts.join('.'), key)).toThrow();
  });

  it('builds an authenticator URI with a base32 secret', () => {
    const secret = Buffer.from('foo');
    expect(toBase32(secret)).toBe('MZXW6');
    expect(buildOtpAuthUri(secret, 'admin@example.com', 'VTP')).toContain('otpauth://totp/');
    expect(buildOtpAuthUri(secret, 'admin@example.com', 'VTP')).toContain('issuer=VTP');
  });

  it('creates unique recovery codes and deterministic hashes', () => {
    const [first, second] = generateRecoveryCodes(2);
    expect(first).toMatch(/^[A-F0-9]{5}(-[A-F0-9]{5}){3}$/);
    expect(first).not.toBe(second);
    expect(hashRecoveryCode(first!)).toBe(hashRecoveryCode(first!.toLowerCase()));
    expect(() => hashRecoveryCode('not-a-code')).toThrow();
  });
});
