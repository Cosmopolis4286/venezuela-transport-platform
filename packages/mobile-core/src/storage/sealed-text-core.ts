import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from '@noble/ciphers/utils.js';

/** Marks a sealed file; anything else that looks like JSON is an older, unencrypted file. */
export const SEALED_PREFIX = 'v1:';
export const KEY_BYTES = 32;
export const NONCE_BYTES = 12;

/** AES-256-GCM: `v1:` + hex(nonce + ciphertext + tag). The tag makes a changed file fail to open. */
export function sealWith(key: Uint8Array, nonce: Uint8Array, plain: string): string {
  const sealed = gcm(key, nonce).encrypt(utf8ToBytes(plain));
  const all = new Uint8Array(nonce.length + sealed.length);
  all.set(nonce);
  all.set(sealed, nonce.length);
  return SEALED_PREFIX + bytesToHex(all);
}

/**
 * The text of a stored file: decrypted if sealed, as is if it is an older plain JSON file (it is
 * sealed the next time it is written), and null if it cannot be opened (wrong key or damaged).
 */
export function openWith(key: Uint8Array, stored: string): string | null {
  if (!stored.startsWith(SEALED_PREFIX)) {
    const start = stored.trimStart()[0];
    return start === '{' || start === '[' ? stored : null;
  }
  try {
    const all = hexToBytes(stored.slice(SEALED_PREFIX.length));
    if (all.length <= NONCE_BYTES) return null;
    const plain = gcm(key, all.subarray(0, NONCE_BYTES)).decrypt(all.subarray(NONCE_BYTES));
    return bytesToUtf8(plain);
  } catch {
    return null;
  }
}
