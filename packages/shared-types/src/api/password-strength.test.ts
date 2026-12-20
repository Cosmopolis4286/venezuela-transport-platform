import { describe, expect, it } from 'vitest';
import { passwordStrength, passwordStrengthLevel } from './password-strength.js';

describe('passwordStrength', () => {
  it('flags empty and short passwords', () => {
    expect(passwordStrength('')).toBe('empty');
    expect(passwordStrength('abc123')).toBe('tooShort');
  });
  it('warns about common words, repeats and runs', () => {
    expect(passwordStrength('mipassword99')).toBe('weak');
    expect(passwordStrength('aaaaaaaaaaaa')).toBe('weak');
    expect(passwordStrength('xqzvkwpmtr1234')).not.toBe('strong');
  });
  it('rewards length, variety and passphrases', () => {
    expect(passwordStrength('mulaplataxkzq')).toBe('fair');
    expect(passwordStrength('mulaPlata42xk')).toBe('good');
    expect(passwordStrength('caballo bateria grapa')).toBe('strong');
    expect(passwordStrength('Tr0ub4dor&3xQ9zLmP')).toBe('strong');
  });
  it('maps to meter levels', () => {
    expect(passwordStrengthLevel('empty')).toBe(0);
    expect(passwordStrengthLevel('strong')).toBe(4);
  });
});
