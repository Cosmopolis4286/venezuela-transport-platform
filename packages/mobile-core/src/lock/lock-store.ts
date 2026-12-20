import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { biometricKindOf, type BiometricKind } from './lock-rules';

/** Where an app keeps its "lock on open" choice, and what it is until the person decides. */
export interface LockSetting {
  /** `expo-secure-store` key, e.g. `vtp.appLock.enabled`. */
  key: string;
  /** Drivers' app: on unless turned off. Passengers' app: off unless turned on. */
  defaultEnabled: boolean;
}

export async function readLockEnabled({ key, defaultEnabled }: LockSetting): Promise<boolean> {
  try {
    const saved = await SecureStore.getItemAsync(key);
    return saved === null ? defaultEnabled : saved === 'on';
  } catch {
    return defaultEnabled;
  }
}

export async function writeLockEnabled(setting: LockSetting, enabled: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(setting.key, enabled ? 'on' : 'off');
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

/** Which biometric the phone reads, to name it on screen. */
export async function biometricKind(): Promise<BiometricKind> {
  try {
    return biometricKindOf(await LocalAuthentication.supportedAuthenticationTypesAsync());
  } catch {
    return 'any';
  }
}

/** True when the phone has a fingerprint or face enrolled (not only a PIN). */
export async function hasBiometrics(): Promise<boolean> {
  try {
    return await LocalAuthentication.isEnrolledAsync();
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
      // The phone's own PIN or pattern also works: an old phone still gets in.
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}

export const isIos = Platform.OS === 'ios';
