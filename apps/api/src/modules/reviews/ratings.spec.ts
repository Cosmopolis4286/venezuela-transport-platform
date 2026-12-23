import { describe, expect, it } from 'vitest';
import { inReviewWindow } from './ratings.js';

describe('inReviewWindow', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');

  it('allows a completed trip inside the 14-day window', () => {
    expect(inReviewWindow(new Date('2026-12-10T12:00:00.000Z'), now)).toBe(true);
  });

  it('allows the exact end of the review window', () => {
    expect(inReviewWindow(new Date('2026-12-09T12:00:00.000Z'), now)).toBe(true);
  });

  it('rejects a completion time in the future', () => {
    expect(inReviewWindow(new Date('2026-12-23T12:01:00.000Z'), now)).toBe(false);
  });

  it('rejects trips outside the review window', () => {
    expect(inReviewWindow(new Date('2026-12-09T11:59:59.999Z'), now)).toBe(false);
  });

  it('rejects a missing completion time', () => {
    expect(inReviewWindow(null, now)).toBe(false);
  });
});
