import { describe, expect, it } from 'vitest';
import { loginProblemMessage, suggestEmail } from './login-hints';

describe('loginProblemMessage', () => {
  it('says how long the lock lasts and offers the code', () => {
    const text = loginProblemMessage({ status: 429, retryAfterSeconds: 610 }, 'x');
    expect(text).toContain('11 minutos');
    expect(text).toContain('código');
    expect(loginProblemMessage({ status: 429, retryAfterSeconds: 20 }, 'x')).toContain('un minuto');
  });

  it('warns only when few attempts are left', () => {
    const base = 'Correo o contraseña incorrectos.';
    expect(loginProblemMessage({ status: 401, attemptsLeft: 8 }, base)).toBe(base);
    expect(loginProblemMessage({ status: 401, attemptsLeft: 2 }, base)).toContain(
      'Te quedan 2 intentos',
    );
    expect(loginProblemMessage({ status: 401, attemptsLeft: 1 }, base)).toContain(
      'Te queda 1 intento',
    );
    expect(loginProblemMessage({ status: 401, attemptsLeft: 0 }, base)).toContain('límite');
    expect(loginProblemMessage({ status: 500 }, base)).toBe(base);
  });
});

describe('suggestEmail', () => {
  it('fixes a typo in a well known domain, and only then', () => {
    expect(suggestEmail('ana@gmial.com')).toBe('ana@gmail.com');
    expect(suggestEmail('ana@hotmial.com')).toBe('ana@hotmail.com');
    expect(suggestEmail('ana@gmail.com')).toBeNull();
    expect(suggestEmail('ana@empresa.com.ve')).toBeNull();
    expect(suggestEmail('ana')).toBeNull();
  });
});
