/**
 * Matching reported payments against bank movements the staff pasted (ADR-286). Pure text work:
 * nothing is stored and no bank is contacted. The person still decides; this only finds, for each
 * reported operation number, the line of the statement that carries it and checks the amount.
 */

export type StatementMatch = 'exact' | 'amount_differs' | 'none';

export interface StatementCandidate {
  id: string;
  /** The operation number the payer reported (may be only its last digits). */
  reference: string;
  /** The amount expected, e.g. `"1234.50"`. */
  amount: string;
}

export interface StatementResult {
  id: string;
  match: StatementMatch;
  /** `amount_differs`: the amounts found on the matching line, e.g. `["1200.00"]`. */
  lineAmounts: string[];
}

/** Most payments one click confirms: a typo in the list cannot move a whole day of money. */
export const MAX_BULK_CONFIRM = 50;

/** Shortest reference matched: fewer characters collide too often between statement lines. */
export const MIN_STATEMENT_REFERENCE = 4;

const ALNUM_TOKEN = /[a-z0-9]+/gi;
const NUMBER_TOKEN = /\d[\d.,]*\d|\d/g;

const stripZeros = (value: string): string => value.replace(/^0+(?=.)/, '');

const normalizeReference = (value: string): string =>
  stripZeros((value.toLowerCase().match(ALNUM_TOKEN) ?? []).join(''));

/**
 * Cents of a number written the Venezuelan way (`1.234,56`) or the other way (`1,234.56`);
 * null when it is not an amount. One separator followed by exactly two digits is decimal; followed
 * by three digits it groups thousands.
 */
function toCents(token: string): number | null {
  const lastDot = token.lastIndexOf('.');
  const lastComma = token.lastIndexOf(',');
  let decimalAt = -1;
  if (lastDot !== -1 && lastComma !== -1) {
    decimalAt = Math.max(lastDot, lastComma);
  } else if (lastDot !== -1 || lastComma !== -1) {
    const at = Math.max(lastDot, lastComma);
    const separator = token[at]!;
    const times = token.split(separator).length - 1;
    if (times === 1 && token.length - at - 1 !== 3) decimalAt = at;
  }
  const whole = (decimalAt === -1 ? token : token.slice(0, decimalAt)).replace(/[.,]/g, '');
  const fraction = decimalAt === -1 ? '' : token.slice(decimalAt + 1);
  if (fraction.length > 2 || !/^\d+$/.test(whole) || (fraction && !/^\d+$/.test(fraction))) {
    return null;
  }
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0') || '0');
}

/** Dates, times and the number after "Ref"/"Operación" are not amounts. */
const NOT_AMOUNTS =
  /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b|\b(?:ref(?:erencia)?|oper(?:aci[oó]n)?|nro|n[°º])\.?:?\s*#?\s*[a-z0-9]+/gi;

/** Amounts written on a line. Long plain digit strings are operation numbers, not amounts. */
export function amountsInLine(line: string): number[] {
  const found: number[] = [];
  for (const token of line.replace(NOT_AMOUNTS, ' ').match(NUMBER_TOKEN) ?? []) {
    if (/^\d{8,}$/.test(token)) continue;
    const cents = toCents(token);
    if (cents !== null) found.push(cents);
  }
  return found;
}

const money = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Does a statement line carry this operation number (whole, or as the last digits)? */
function carries(line: string, reference: string): boolean {
  if (reference.length < MIN_STATEMENT_REFERENCE) return false;
  return (line.toLowerCase().match(ALNUM_TOKEN) ?? []).some((token) =>
    stripZeros(token).endsWith(reference),
  );
}

/**
 * For each reported payment: `exact` when a line carries its operation number and the same
 * amount, `amount_differs` when a line carries the number but not the amount, `none` otherwise.
 */
export function matchStatement(
  candidates: readonly StatementCandidate[],
  statement: string,
): StatementResult[] {
  const lines = statement
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return candidates.map(({ id, reference, amount }) => {
    const wanted = normalizeReference(reference);
    const expected = toCents(amount);
    const onLines = lines.filter((line) => carries(line, wanted));
    if (onLines.length === 0 || expected === null) return { id, match: 'none', lineAmounts: [] };
    const exact = onLines.some((line) => amountsInLine(line).includes(expected));
    if (exact) return { id, match: 'exact', lineAmounts: [] };
    const seen = [...new Set(onLines.flatMap(amountsInLine))].map(money);
    return { id, match: 'amount_differs', lineAmounts: seen };
  });
}
