/** Letters of a Venezuelan RIF: natural person, foreigner, company, passport, government, commune. */
const RIF_PATTERN = /^([JGVEPC])-?(\d{8})-?(\d)$/i;

/** Value of the letter in the SENIAT check-digit formula. */
const LETTER_VALUE: Record<string, number> = { V: 1, E: 2, J: 3, P: 4, G: 5, C: 3 };
const WEIGHTS = [4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** `J-12345678-9` from what the person typed (any case, with or without dashes), or null. */
export function normalizeRif(input: string): string | null {
  const match = RIF_PATTERN.exec(input.trim().replace(/\s+/g, ''));
  if (!match) return null;
  const [, letter, number, check] = match;
  return `${letter!.toUpperCase()}-${number}-${check}`;
}

/** The check digit a RIF with this letter and 8 digits should end with. */
export function rifCheckDigit(letter: string, digits: string): number | null {
  const value = LETTER_VALUE[letter.toUpperCase()];
  if (value === undefined || !/^\d{8}$/.test(digits)) return null;
  const numbers = [value, ...digits.split('').map(Number)];
  const sum = numbers.reduce((total, n, i) => total + n * WEIGHTS[i]!, 0);
  const result = 11 - (sum % 11);
  return result >= 10 ? 0 : result;
}

export type RifCheck =
  /** Nothing typed yet. */
  | { state: 'empty' }
  /** What is typed cannot be a RIF (yet). */
  | { state: 'incomplete' }
  /** The format is right but the last digit is not the one the formula gives. */
  | { state: 'check_mismatch'; rif: string; expected: number }
  | { state: 'ok'; rif: string };

/** What to tell the person about the RIF they are typing. The API only checks the format. */
export function checkRif(input: string): RifCheck {
  if (!input.trim()) return { state: 'empty' };
  const rif = normalizeRif(input);
  if (!rif) return { state: 'incomplete' };
  const [letter, digits, check] = rif.split('-') as [string, string, string];
  const expected = rifCheckDigit(letter, digits);
  if (expected !== null && expected !== Number(check)) {
    return { state: 'check_mismatch', rif, expected };
  }
  return { state: 'ok', rif };
}
