import { describe, expect, it } from 'vitest';
import {
  ACCESS_CODE_ALPHABET,
  ACCESS_CODE_LENGTH,
  formatAccessCode,
  normalizeAccessCode,
} from './access-codes.js';

describe('access codes', () => {
  it('has no look-alike characters and a size that is hard to guess', () => {
    expect(ACCESS_CODE_ALPHABET).toHaveLength(32);
    for (const bad of ['I', 'O', '0', '1']) expect(ACCESS_CODE_ALPHABET).not.toContain(bad);
    expect(ACCESS_CODE_LENGTH).toBe(8);
  });

  it('reads a code as typed', () => {
    expect(normalizeAccessCode('k7qm-4xp2')).toBe('K7QM4XP2');
    expect(normalizeAccessCode(' K7QM 4XP2 ')).toBe('K7QM4XP2');
    expect(normalizeAccessCode('K7QM4XP')).toBeNull();
    expect(normalizeAccessCode('K7QM4XPO')).toBeNull();
    expect(normalizeAccessCode('K7QM4XP10')).toBeNull();
  });

  it('shows a code in two groups', () => {
    expect(formatAccessCode('K7QM4XP2')).toBe('K7QM-4XP2');
  });
});
