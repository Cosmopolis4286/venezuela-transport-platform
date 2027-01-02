import type { StaffCredential } from '@vtp/shared-types';
import { qrKind, shownCredential, staffVerdict, vehicleVerdict } from './staff-credential';

const base: StaffCredential = {
  id: 'c1',
  organizationId: 'o1',
  organizationName: 'Línea',
  role: 'driver',
  status: 'active',
  issuedAt: '2026-01-01T00:00:00Z',
  expiresAt: '2026-06-30T00:00:00Z',
  revokedAt: null,
};

describe('staff credential helpers', () => {
  it('tells the code families apart', () => {
    expect(qrKind(`VTPS1.${'a'.repeat(32)}`)).toBe('staff');
    expect(qrKind(`VTPV1.${'a'.repeat(32)}`)).toBe('vehicle');
    expect(qrKind('VTP1.6f1c2a3b-1d2e-4f50-8a9b-0c1d2e3f4a5b')).toBe('ticket');
    expect(qrKind('https://example.com')).toBe('other');
  });

  it('shows only the active, unexpired credential this phone holds', () => {
    const now = Date.parse('2026-03-01T00:00:00Z');
    expect(shownCredential('c1', [base], now)?.id).toBe('c1');
    expect(shownCredential(null, [base], now)).toBeNull();
    expect(shownCredential('other', [base], now)).toBeNull();
    expect(shownCredential('c1', [{ ...base, status: 'revoked' }], now)).toBeNull();
    expect(shownCredential('c1', [base], Date.parse('2026-07-01T00:00:00Z'))).toBeNull();
  });

  it('has a verdict for every result', () => {
    expect(staffVerdict('valid').tone).toBe('success');
    expect(staffVerdict('expired').tone).toBe('warning');
    expect(staffVerdict('revoked').tone).toBe('error');
    expect(staffVerdict('inactive').tone).toBe('error');
    expect(vehicleVerdict('valid').tone).toBe('success');
    expect(vehicleVerdict('documents_expired').tone).toBe('error');
    expect(vehicleVerdict('revoked').tone).toBe('error');
  });

  it('speaks the language asked for', () => {
    expect(staffVerdict('valid', 'en').title).toBe('Credential valid');
    expect(vehicleVerdict('revoked', 'pt-BR').title).toBe('Adesivo anulado');
  });
});
