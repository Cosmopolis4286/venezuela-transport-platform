import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'vtp.transport.device';
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
let memory: string | null = null;

/**
 * The id of this installation (ADR-193): random, created once, kept in secure storage (never
 * synced or backed up), so a stolen session token alone does not look like this phone. The API
 * decides how far to trust it; the line approves each driver's extra phones in the portal.
 */
export async function deviceId(): Promise<string> {
  if (memory) return memory;
  if (Platform.OS !== 'web') {
    try {
      const saved = await SecureStore.getItemAsync(KEY, options);
      if (saved) return (memory = saved);
    } catch {
      // Unreadable storage: use an id for this run only; the line sees it as a new phone.
    }
  }
  const created = Crypto.randomUUID();
  if (Platform.OS !== 'web') {
    try {
      await SecureStore.setItemAsync(KEY, created, options);
    } catch {
      // Same: a phone that cannot keep its id is reviewed every time.
    }
  }
  return (memory = created);
}

/** A short name the line recognises in its list, e.g. "android 15". */
export function deviceLabel(): string {
  return `${Platform.OS} ${String(Platform.Version)}`.slice(0, 80);
}
