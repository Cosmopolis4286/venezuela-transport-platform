import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { bytesToHex, hexToBytes } from '@noble/ciphers/utils.js';
import { KEY_BYTES, NONCE_BYTES, openWith, sealWith } from './sealed-text-core';

const KEY_NAME = 'vtp.file-key';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let key: Uint8Array | null = null;

/**
 * The key that seals the files kept for working without signal. It lives in the secure store
 * (Keychain/Keystore, this device only), never next to the files; the stores read synchronously,
 * so the synchronous API is used. Lost key (reinstall, new lock screen): the files open as empty.
 */
function fileKey(): Uint8Array {
  if (key) return key;
  const stored = SecureStore.getItem(KEY_NAME, OPTIONS);
  if (stored && stored.length === KEY_BYTES * 2) {
    key = hexToBytes(stored);
    return key;
  }
  const fresh = getRandomBytes(KEY_BYTES);
  SecureStore.setItem(KEY_NAME, bytesToHex(fresh), OPTIONS);
  key = fresh;
  return key;
}

/** Encrypts the text of a file kept on the phone (passengers' names, PINs, tickets). */
export function sealText(plain: string): string {
  return sealWith(fileKey(), getRandomBytes(NONCE_BYTES), plain);
}

/** The text sealed by `sealText`; null if it cannot be opened. Older plain JSON files still open. */
export function openText(stored: string): string | null {
  return openWith(fileKey(), stored);
}
