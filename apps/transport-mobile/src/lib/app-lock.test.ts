import { RECENT_UNLOCK_MS, unlockIsRecent } from './app-lock';

describe('unlockIsRecent', () => {
  it('accepts an unlock from a few minutes ago', () => {
    expect(unlockIsRecent(1_000, 1_000 + RECENT_UNLOCK_MS - 1)).toBe(true);
  });

  it('asks again after the window, or when there was never an unlock', () => {
    expect(unlockIsRecent(1_000, 1_000 + RECENT_UNLOCK_MS)).toBe(false);
    expect(unlockIsRecent(null, 5)).toBe(false);
  });
});
