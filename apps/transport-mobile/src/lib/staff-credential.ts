import {
  DEFAULT_LOCALE,
  STAFF_QR_PREFIX,
  VEHICLE_QR_PREFIX,
  type Locale,
  type VehicleQrResult,
  type StaffCredential,
  type StaffCredentialResult,
} from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

const STAFF_TONE = {
  valid: 'success',
  expired: 'warning',
  revoked: 'error',
  inactive: 'error',
} as const;
const VEHICLE_TONE = {
  valid: 'success',
  documents_expired: 'error',
  inactive: 'error',
  revoked: 'error',
} as const;

/** What the reader's phone shows for each answer; the server decides, the phone only displays. */
export function staffVerdict(
  result: StaffCredentialResult,
  locale: Locale = DEFAULT_LOCALE,
): { tone: 'success' | 'warning' | 'error'; title: string; detail: string } {
  return { tone: STAFF_TONE[result], ...MESSAGES[locale].scanner.staffVerdict[result] };
}

/** A staff code, a ticket code or something else: so each reader sends it to its own validator. */
export function qrKind(data: string): 'staff' | 'vehicle' | 'ticket' | 'other' {
  const value = data.trim();
  if (value.startsWith(STAFF_QR_PREFIX)) return 'staff';
  if (value.startsWith(VEHICLE_QR_PREFIX)) return 'vehicle';
  if (value.startsWith('VTP1.')) return 'ticket';
  return 'other';
}

/** The credential still worth showing: active, not expired and the one this phone holds. */
export function shownCredential(
  storedId: string | null,
  credentials: StaffCredential[],
  now = Date.now(),
): StaffCredential | null {
  if (!storedId) return null;
  const found = credentials.find((c) => c.id === storedId);
  return found && found.status === 'active' && Date.parse(found.expiresAt) > now ? found : null;
}

/** What the reader shows for a vehicle sticker; the server decides. */
export function vehicleVerdict(
  result: VehicleQrResult,
  locale: Locale = DEFAULT_LOCALE,
): { tone: 'success' | 'warning' | 'error'; title: string; detail: string } {
  return { tone: VEHICLE_TONE[result], ...MESSAGES[locale].scanner.vehicleVerdict[result] };
}
