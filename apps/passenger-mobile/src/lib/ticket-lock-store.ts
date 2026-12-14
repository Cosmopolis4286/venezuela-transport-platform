import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const KEY = 'vtp.ticketLock.enabled';

/** The ticket lock is opt-in: off unless the passenger turned it on. */
export async function readTicketLock(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(KEY)) === 'on';
  } catch {
    return false;
  }
}

export async function writeTicketLock(enabled: boolean): Promise<void> {
  try {
    if (enabled) await SecureStore.setItemAsync(KEY, 'on');
    else await SecureStore.deleteItemAsync(KEY);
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
export async function askUnlock(message: string, cancelLabel: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
      cancelLabel,
      // The phone's own PIN or pattern also works.
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
