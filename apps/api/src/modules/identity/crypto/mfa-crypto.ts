import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function assertEncryptionKey(key: Buffer): void {
  if (key.length !== 32) throw new Error('MFA encryption key must be exactly 32 bytes');
}

/** Generates a 160-bit secret compatible with common authenticator applications. */
export function generateTotpSecret(): Buffer {
  return randomBytes(20);
}

/** AES-256-GCM authenticated encryption. The serialized value is versioned for future rotation. */
export function encryptTotpSecret(secret: Buffer, key: Buffer): string {
  assertEncryptionKey(key);
  if (secret.length < 16 || secret.length > 64) throw new Error('Invalid TOTP secret length');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

/** Throws on malformed input, unsupported versions, or authentication-tag failure. */
export function decryptTotpSecret(encrypted: string, key: Buffer): Buffer {
  assertEncryptionKey(key);
  const [version, ivText, tagText, ciphertextText, extra] = encrypted.split('.');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText || extra !== undefined) {
    throw new Error('Invalid encrypted TOTP secret');
  }
  const iv = Buffer.from(ivText, 'base64url');
  const tag = Buffer.from(tagText, 'base64url');
  const ciphertext = Buffer.from(ciphertextText, 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length < 16 || ciphertext.length > 64) {
    throw new Error('Invalid encrypted TOTP secret');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const secret = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  if (secret.length < 16 || secret.length > 64) throw new Error('Invalid TOTP secret');
  return secret;
}

/** RFC 6238 TOTP (HMAC-SHA1, 30-second step, six digits), accepting a bounded clock skew. */
export function generateTotpCode(secret: Buffer, timestampMs = Date.now()): string {
  if (secret.length < 16 || !Number.isFinite(timestampMs) || timestampMs < 0) {
    throw new Error('Invalid TOTP input');
  }
  const counter = BigInt(Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS));
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(counter);
  const digest = createHmac('sha1', secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpCode(
  secret: Buffer,
  candidate: string,
  timestampMs = Date.now(),
  window = 1,
): boolean {
  if (!/^\d{6}$/.test(candidate) || !Number.isInteger(window) || window < 0 || window > 1) {
    return false;
  }
  const supplied = Buffer.from(candidate, 'ascii');
  let valid = false;
  for (let offset = -window; offset <= window; offset += 1) {
    const expected = Buffer.from(
      generateTotpCode(secret, timestampMs + offset * TOTP_PERIOD_SECONDS * 1000),
      'ascii',
    );
    valid = timingSafeEqual(supplied, expected) || valid;
  }
  return valid;
}

export function toBase32(value: Buffer): string {
  let bits = 0;
  let accumulator = 0;
  let output = '';
  for (const byte of value) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(accumulator >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(accumulator << (5 - bits)) & 31];
  return output;
}

export function buildOtpAuthUri(secret: Buffer, accountName: string, issuer: string): string {
  const account = accountName.trim();
  const provider = issuer.trim();
  if (!account || !provider) throw new Error('TOTP account and issuer are required');
  const label = encodeURIComponent(`${provider}:${account}`);
  const params = new URLSearchParams({
    secret: toBase32(secret),
    issuer: provider,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Recovery codes carry 80 bits of entropy; SHA-256 is suitable for these random one-time values. */
export function generateRecoveryCodes(count = 10): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 20)
    throw new Error('Invalid recovery code count');
  return Array.from({ length: count }, () => {
    const raw = randomBytes(10).toString('hex').toUpperCase();
    return raw.match(/.{1,5}/g)!.join('-');
  });
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.replace(/-/g, '').toUpperCase();
  if (!/^[0-9A-F]{20}$/.test(normalized)) throw new Error('Invalid recovery code');
  return createHash('sha256').update(normalized, 'ascii').digest('hex');
}
