/** Shortest password the API accepts (NIST SP 800-63B: length, no composition rules). */
export const PASSWORD_MIN_LENGTH = 10;

export type PasswordStrength = 'empty' | 'tooShort' | 'weak' | 'fair' | 'good' | 'strong';

/** Passwords everybody tries first; the API's rules allow them, but we warn. */
const COMMON = ['password', 'contrasena', 'contraseña', 'venezuela', 'qwerty', '123456', 'abcdef'];

/**
 * A quick, offline hint shown while typing a new password (never a rule: the API only demands
 * `PASSWORD_MIN_LENGTH`). Rewards length and variety, penalizes repeats, runs and common words.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (!password) return 'empty';
  if (password.length < PASSWORD_MIN_LENGTH) return 'tooShort';
  const lower = password.toLowerCase();
  if (COMMON.some((word) => lower.includes(word))) return 'weak';
  if (new Set(password).size <= 3) return 'weak';
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  const sequential = /(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef)/.test(lower);
  let score = password.length >= 16 ? 2 : password.length >= 13 ? 1 : 0;
  score += classes >= 3 ? 1 : 0;
  score += /\s/.test(password) ? 1 : 0; // passphrases
  if (sequential) score -= 1;
  if (score >= 3) return 'strong';
  if (score === 2) return 'good';
  return score === 1 ? 'fair' : 'weak';
}

/** 0..4 bars for a meter. */
export function passwordStrengthLevel(strength: PasswordStrength): number {
  return { empty: 0, tooShort: 1, weak: 1, fair: 2, good: 3, strong: 4 }[strength];
}
