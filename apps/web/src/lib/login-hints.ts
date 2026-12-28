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

/** Why the person is asked to sign in, from the page they were heading to (`?next=`). */
export function nextContext(next: string): string | null {
  let path = next.split('?')[0] ?? '';
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (/^\/[a-z]{2}(-[A-Z]{2})?\/reserva\//.test(path))
    return 'Inicia sesión para ver y guardar tu reserva.';
  if (path.startsWith('/portal/bookings')) return 'Inicia sesión para ver tu reserva.';
  if (path.startsWith('/portal/taxi')) return 'Inicia sesión para seguir tu viaje.';
  if (path.startsWith('/admin')) return 'Inicia sesión con tu cuenta de administración.';
  if (path.startsWith('/portal/organizations'))
    return 'Inicia sesión para entrar al panel de tu empresa.';
  if (path === '/portal' || path === '/') return null;
  return path.startsWith('/portal') ? 'Inicia sesión para continuar.' : null;
}

/** «4:05» for 245 seconds: the wait shown while a lockout counts down. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** Keeps the digits only and at most `length` of them (what a paste or an SMS autofill brings). */
export function onlyDigits(value: string, length = 6): string {
  return value.replace(/\D/g, '').slice(0, length);
}

/** What someone typed in the single «correo o teléfono» box (ADR-353). */
export type ContactKind = 'email' | 'phone' | 'empty';

/** An «@» means e-mail; anything else is taken as a phone number. */
export function detectContact(value: string): ContactKind {
  const text = value.trim();
  if (!text) return 'empty';
  return text.includes('@') ? 'email' : 'phone';
}
