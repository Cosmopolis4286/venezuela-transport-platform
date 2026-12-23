import { describe, expect, it } from 'vitest';
import { reviewSignals, type SignalInput } from './review-signals.js';

const base: SignalInput = {
  documents: [
    { kind: 'identity_document', sha256: 'a', expiresOn: null },
    { kind: 'driver_license', sha256: 'b', expiresOn: '2030-01-01' },
  ],
  kindsSeenElsewhere: [],
  rejectedBefore: 0,
  contactVerified: true,
  today: '2026-06-01',
};

describe('reviewSignals', () => {
  it('has nothing to say about a clean application', () => {
    expect(reviewSignals(base)).toEqual([]);
  });

  it('flags the same file uploaded as two documents', () => {
    const signals = reviewSignals({
      ...base,
      documents: [
        { kind: 'identity_document', sha256: 'a', expiresOn: null },
        { kind: 'driver_license', sha256: 'a', expiresOn: null },
        { kind: 'medical_certificate', sha256: 'c', expiresOn: null },
      ],
    });
    expect(signals).toEqual([
      {
        code: 'file_reused_in_application',
        severity: 'warning',
        kinds: ['identity_document', 'driver_license'],
      },
    ]);
  });

  it('flags files that also appear in another application', () => {
    expect(reviewSignals({ ...base, kindsSeenElsewhere: ['driver_license'] })).toEqual([
      { code: 'file_seen_in_other_application', severity: 'warning', kinds: ['driver_license'] },
    ]);
  });

  it('flags documents expiring within 90 days, and only those', () => {
    const near = reviewSignals({
      ...base,
      documents: [{ kind: 'driver_license', sha256: 'b', expiresOn: '2026-08-30' }],
    });
    expect(near).toEqual([
      { code: 'document_expires_soon', severity: 'info', kinds: ['driver_license'] },
    ]);
    const far = reviewSignals({
      ...base,
      documents: [{ kind: 'driver_license', sha256: 'b', expiresOn: '2026-09-02' }],
    });
    expect(far).toEqual([]);
  });

  it('reports earlier rejections and unverified contacts', () => {
    expect(reviewSignals({ ...base, rejectedBefore: 2, contactVerified: false })).toEqual([
      { code: 'previous_rejections', severity: 'info', count: 2 },
      { code: 'contact_unverified', severity: 'warning' },
    ]);
  });
});
