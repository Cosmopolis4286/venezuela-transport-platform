import type { OrganizationDocument, OrganizationDocumentsResponse } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  daysUntil,
  documentProgress,
  documentRows,
  documentState,
  expiryLabel,
} from './org-documents';

const today = '2026-12-25';
const doc = (extra: Partial<OrganizationDocument>): OrganizationDocument =>
  ({ kind: 'rif', status: 'accepted', expiresOn: null, ...extra }) as OrganizationDocument;

describe('organization documents', () => {
  it('counts days', () => {
    expect(daysUntil('2026-12-30', today)).toBe(5);
    expect(daysUntil('2026-12-20', today)).toBe(-5);
  });

  it('words the expiry', () => {
    expect(expiryLabel('2026-12-25', today)).toBe('Vence hoy');
    expect(expiryLabel('2026-12-26', today)).toBe('Vence mañana');
    expect(expiryLabel('2027-01-04', today)).toBe('Vence en 10 días');
  });

  it('classifies each paper', () => {
    expect(documentState(undefined, today)).toBe('missing');
    expect(documentState(doc({ status: 'rejected' }), today)).toBe('rejected');
    expect(documentState(doc({ expiresOn: '2026-12-01' }), today)).toBe('expired');
    expect(documentState(doc({ expiresOn: '2027-01-05' }), today)).toBe('expiring');
    expect(documentState(doc({ expiresOn: '2027-06-05' }), today)).toBe('accepted');
    expect(documentState(doc({ status: 'pending' }), today)).toBe('pending');
  });

  it('sorts what needs you first and summarizes', () => {
    const result = {
      required: ['rif', 'permit', 'id'],
      documents: [doc({ kind: 'rif' as never }), doc({ kind: 'id' as never, status: 'pending' })],
      missing: ['permit'],
      complete: false,
    } as unknown as OrganizationDocumentsResponse;
    const rows = documentRows(result, today);
    expect(rows.map((r) => r.state)).toEqual(['missing', 'pending', 'accepted']);
    expect(documentProgress(rows)).toBe('1 de 3 listos · 1 falta · 1 en revisión');
  });
});
