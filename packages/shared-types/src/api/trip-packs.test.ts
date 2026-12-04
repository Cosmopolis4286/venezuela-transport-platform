import { describe, expect, it } from 'vitest';
import { nextMonday } from './trip-packs.js';

describe('nextMonday', () => {
  it('is the Monday after today, a week later when today is Monday', () => {
    expect(nextMonday('2026-12-04')).toBe('2026-12-07'); // Friday
    expect(nextMonday('2026-12-06')).toBe('2026-12-07'); // Sunday night still books Monday
    expect(nextMonday('2026-12-07')).toBe('2026-12-14'); // Monday
  });
});
