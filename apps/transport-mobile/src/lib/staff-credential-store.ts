import { openText, sealText } from '@vtp/mobile-core';
import { File, Paths } from 'expo-file-system';

/** The QR this phone holds for an organization; sealed like the other files kept on the phone. */
export interface StoredCredential {
  credentialId: string;
  qr: string;
}

const fileOf = (organizationId: string) =>
  new File(Paths.document, `staff-credential-${organizationId}.json`);

export function readStoredCredential(organizationId: string): StoredCredential | null {
  try {
    const file = fileOf(organizationId);
    if (!file.exists) return null;
    const text = openText(file.textSync());
    return text ? (JSON.parse(text) as StoredCredential) : null;
  } catch {
    return null;
  }
}

export function saveStoredCredential(organizationId: string, value: StoredCredential): void {
  try {
    const file = fileOf(organizationId);
    if (!file.exists) file.create();
    file.write(sealText(JSON.stringify(value)));
  } catch {
    // The code is still shown now; it can be issued again if it could not be kept.
  }
}

export function clearStoredCredential(organizationId: string): void {
  try {
    const file = fileOf(organizationId);
    if (file.exists) file.delete();
  } catch {
    // Nothing to clean.
  }
}
