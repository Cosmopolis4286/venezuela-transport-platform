import {
  STAFF_QR_PREFIX,
  type StaffCredential,
  type StaffCredentialResult,
} from '@vtp/shared-types';

/** What the reader's phone shows for each answer; the server decides, the phone only displays. */
export function staffVerdict(result: StaffCredentialResult): {
  tone: 'success' | 'warning' | 'error';
  title: string;
  detail: string;
} {
  switch (result) {
    case 'valid':
      return {
        tone: 'success',
        title: 'Credencial vigente',
        detail: 'Compara la foto y el nombre con la persona.',
      };
    case 'expired':
      return {
        tone: 'warning',
        title: 'Credencial vencida',
        detail: 'Pídele que la renueve en su app.',
      };
    case 'revoked':
      return {
        tone: 'error',
        title: 'Credencial revocada',
        detail: 'Ya no vale. No le des acceso por este código.',
      };
    case 'inactive':
      return {
        tone: 'error',
        title: 'Ya no está activo en esta organización',
        detail: 'Su membresía, su cuenta o su verificación de identidad ya no están vigentes.',
      };
  }
}

/** A staff code, a ticket code or something else: so each reader sends it to its own validator. */
export function qrKind(data: string): 'staff' | 'ticket' | 'other' {
  const value = data.trim();
  if (value.startsWith(STAFF_QR_PREFIX)) return 'staff';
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
