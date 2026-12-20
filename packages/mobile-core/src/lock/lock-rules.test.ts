import { describe, expect, it } from 'vitest';
import { LOCK_GRACE_MS, biometricKindOf, shouldLock } from './lock-rules';

const base = { enabled: true, secured: true, coldStart: false, leftAt: null, now: 1_000_000 };

describe('shouldLock', () => {
  it('locks on a cold start', () => {
    expect(shouldLock({ ...base, coldStart: true })).toBe(true);
  });
  it('locks after the grace period in the background, not before', () => {
    expect(shouldLock({ ...base, leftAt: base.now - LOCK_GRACE_MS })).toBe(true);
    expect(shouldLock({ ...base, leftAt: base.now - LOCK_GRACE_MS + 1 })).toBe(false);
  });
  it('never locks when off or when the phone has no screen lock', () => {
    expect(shouldLock({ ...base, coldStart: true, enabled: false })).toBe(false);
    expect(shouldLock({ ...base, coldStart: true, secured: false })).toBe(false);
  });
});

describe('biometricKindOf', () => {
  it('names the single kind the phone has', () => {
    expect(biometricKindOf([1])).toBe('fingerprint');
    expect(biometricKindOf([2])).toBe('face');
    expect(biometricKindOf([3])).toBe('iris');
  });
  it('is generic with several or none', () => {
    expect(biometricKindOf([1, 2])).toBe('any');
    expect(biometricKindOf([])).toBe('any');
  });
});
