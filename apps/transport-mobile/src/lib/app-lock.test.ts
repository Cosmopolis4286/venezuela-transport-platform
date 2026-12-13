import { LOCK_GRACE_MS, RECENT_UNLOCK_MS, shouldLock, unlockIsRecent } from './app-lock';

const base = { enabled: true, secured: true, coldStart: false, leftAt: null, now: 1_000_000 };

describe('shouldLock', () => {
  it('locks on a cold start', () => {
    expect(shouldLock({ ...base, coldStart: true })).toBe(true);
  });

  it('does not lock for a short trip to another app', () => {
    expect(shouldLock({ ...base, leftAt: base.now - (LOCK_GRACE_MS - 1) })).toBe(false);
  });

  it('locks after the grace time in the background', () => {
    expect(shouldLock({ ...base, leftAt: base.now - LOCK_GRACE_MS })).toBe(true);
  });

  it('never locks when turned off or when the phone has no screen lock', () => {
    expect(shouldLock({ ...base, coldStart: true, enabled: false })).toBe(false);
    expect(shouldLock({ ...base, coldStart: true, secured: false })).toBe(false);
  });

  it('does not lock while the app stays open', () => {
    expect(shouldLock(base)).toBe(false);
  });
});

describe('unlockIsRecent', () => {
  it('accepts an unlock from a few minutes ago', () => {
    expect(unlockIsRecent(1_000, 1_000 + RECENT_UNLOCK_MS - 1)).toBe(true);
  });

  it('asks again after the window, or when there was never an unlock', () => {
    expect(unlockIsRecent(1_000, 1_000 + RECENT_UNLOCK_MS)).toBe(false);
    expect(unlockIsRecent(null, 5)).toBe(false);
  });
});
