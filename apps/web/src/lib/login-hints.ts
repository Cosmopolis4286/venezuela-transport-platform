/** Texts and helpers for the sign-in screen (ADR-280). Pure, so they are unit tested. */

export interface LoginProblem {
  status: number;
  attemptsLeft?: number;
  retryAfterSeconds?: number;
}

/** What to tell someone whose password sign-in failed, with the API's numbers when it gave them. */
export function loginProblemMessage(problem: LoginProblem, base: string): string {
  if (problem.status === 429 && problem.retryAfterSeconds) {
    const minutes = Math.ceil(problem.retryAfterSeconds / 60);
    const wait = minutes <= 1 ? 'un minuto' : `${minutes} minutos`;
    return `Demasiados intentos fallidos. Podrás volver a intentarlo en ${wait}; mientras tanto puedes entrar con un código.`;
  }
  if (problem.status === 401 && problem.attemptsLeft !== undefined && problem.attemptsLeft <= 3) {
    if (problem.attemptsLeft === 0) {
      return `${base} Llegaste al límite: el próximo intento se bloqueará unos minutos. Puedes entrar con un código.`;
    }
    const left =
      problem.attemptsLeft === 1
        ? 'Te queda 1 intento'
        : `Te quedan ${problem.attemptsLeft} intentos`;
    return `${base} ${left} antes de un bloqueo temporal.`;
  }
  return base;
}

const DOMAINS = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'yahoo.com',
  'icloud.com',
  'live.com',
  'yahoo.es',
  'hotmail.es',
];

/** Damerau-free edit distance, enough for domain typos. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length]!;
}

/** "ana@gmial.com" → "ana@gmail.com"; null when the domain looks right or nothing is close. */
export function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  if (domain.length < 4 || DOMAINS.includes(domain)) return null;
  const best = DOMAINS.map((candidate) => ({ candidate, d: distance(domain, candidate) })).sort(
    (x, y) => x.d - y.d,
  )[0];
  return best && best.d <= 2 ? `${email.slice(0, at)}@${best.candidate}` : null;
}
