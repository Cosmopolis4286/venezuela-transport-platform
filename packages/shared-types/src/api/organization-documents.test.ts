import { describe, expect, it } from 'vitest';
import {
  organizationDocumentsComplete,
  requiredOrganizationDocuments,
} from './organization-documents.js';

describe('organization documents', () => {
  it('asks for what each kind of organization needs', () => {
    expect(requiredOrganizationDocuments('bus_company')).toEqual([
      'rif_certificate',
      'constitutive_act',
      'transport_permit',
      'legal_representative_id',
    ]);
    expect(requiredOrganizationDocuments('taxi_line')).toEqual([
      'rif_certificate',
      'transport_permit',
      'legal_representative_id',
    ]);
    expect(requiredOrganizationDocuments('terminal')).toEqual([
      'rif_certificate',
      'constitutive_act',
      'legal_representative_id',
    ]);
  });

  it('is complete only with every required document accepted and current', () => {
    const accepted = (
      kind: 'rif_certificate' | 'transport_permit' | 'legal_representative_id',
    ) => ({
      kind,
      status: 'accepted' as const,
      expiresOn: null,
    });
    const all = [
      accepted('rif_certificate'),
      accepted('transport_permit'),
      accepted('legal_representative_id'),
    ];
    expect(organizationDocumentsComplete('moto_line', all, '2026-12-23')).toBe(true);
    expect(organizationDocumentsComplete('moto_line', all.slice(1), '2026-12-23')).toBe(false);
    expect(
      organizationDocumentsComplete(
        'moto_line',
        [{ ...all[0]!, status: 'pending' as never }, ...all.slice(1)],
        '2026-12-23',
      ),
    ).toBe(false);
    expect(
      organizationDocumentsComplete(
        'moto_line',
        [all[0]!, { ...all[1]!, expiresOn: '2026-12-22' }, all[2]!],
        '2026-12-23',
      ),
    ).toBe(false);
  });
});
