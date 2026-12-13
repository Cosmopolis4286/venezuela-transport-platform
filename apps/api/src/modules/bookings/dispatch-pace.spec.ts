import { describe, expect, it } from 'vitest';
import { isOverDispatchPace, MAX_DISPATCH_ACTIONS_PER_WINDOW } from './dispatch-pace.js';

describe('dispatch pace', () => {
  it('lets an account act until it reaches the limit', () => {
    expect(isOverDispatchPace(0)).toBe(false);
    expect(isOverDispatchPace(MAX_DISPATCH_ACTIONS_PER_WINDOW - 1)).toBe(false);
  });

  it('stops it at the limit', () => {
    expect(isOverDispatchPace(MAX_DISPATCH_ACTIONS_PER_WINDOW)).toBe(true);
    expect(isOverDispatchPace(MAX_DISPATCH_ACTIONS_PER_WINDOW + 3)).toBe(true);
  });
});
