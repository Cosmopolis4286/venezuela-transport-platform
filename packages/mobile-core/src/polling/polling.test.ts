import { describe, expect, it } from 'vitest';
import { shouldPoll } from './polling';

describe('shouldPoll', () => {
  it('polls only with the app open, the screen in front and the feature on', () => {
    expect(shouldPoll({ enabled: true, appActive: true, focused: true })).toBe(true);
    expect(shouldPoll({ enabled: false, appActive: true, focused: true })).toBe(false);
    expect(shouldPoll({ enabled: true, appActive: false, focused: true })).toBe(false);
    expect(shouldPoll({ enabled: true, appActive: true, focused: false })).toBe(false);
  });
});
