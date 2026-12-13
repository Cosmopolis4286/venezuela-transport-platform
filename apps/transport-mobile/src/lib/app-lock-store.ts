import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const KEY = 'vtp.appLock.enabled';

/** The lock is on unless the driver turned it off. */
export async function readLockEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(KEY)) !== 'off';
  } catch {
    return true;
  }
}

export async function writeLockEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, 'off');
  } catch {
    // The choice is kept for this session only.
  }
}

/** The phone has a fingerprint, face or PIN/pattern set up (the system accepts any of them). */
export async function phoneIsSecured(): Promise<boolean> {
  try {
    return (
      (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE
    );
  } catch {
    return false;
  }
}

/** Asks for the fingerprint, face or the phone's PIN. True when the person proved who they are. */
export async function askUnlock(message: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
      cancelLabel: 'Cancelar',
      // The phone's own PIN or pattern also works: drivers with an old phone still get in.
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
