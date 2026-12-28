import { describe, expect, it } from 'vitest';
import {
  detectContact,
  formatCountdown,
  onlyDigits,
  loginProblemMessage,
  nextContext,
  suggestEmail,
} from './login-hints';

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

describe('nextContext', () => {
  it('explains why the sign-in is asked from where the person was going', () => {
    expect(nextContext('/es/reserva/abc')).toContain('reserva');
    expect(nextContext('/portal/bookings/1')).toContain('reserva');
    expect(nextContext('/admin/support')).toContain('administración');
    expect(nextContext('/portal/organizations/x')).toContain('empresa');
    expect(nextContext('/portal/otra')).toBe('Inicia sesión para continuar.');
    expect(nextContext('/portal')).toBeNull();
    expect(nextContext('/%E0%A4%A')).toBeNull();
  });
});

describe('formatCountdown', () => {
  it('shows minutes and seconds', () => {
    expect(formatCountdown(245)).toBe('4:05');
    expect(formatCountdown(9)).toBe('0:09');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});

describe('onlyDigits', () => {
  it('keeps six digits from a paste with spaces or dashes', () => {
    expect(onlyDigits('123 456')).toBe('123456');
    expect(onlyDigits('12-34-56-78')).toBe('123456');
    expect(onlyDigits('abc')).toBe('');
  });
});

describe('detectContact', () => {
  it('tells an e-mail from a phone number', () => {
    expect(detectContact('ana@gmail.com')).toBe('email');
    expect(detectContact(' 0412-1234567 ')).toBe('phone');
    expect(detectContact('+58 412 1234567')).toBe('phone');
    expect(detectContact('ana@')).toBe('email');
    expect(detectContact('   ')).toBe('empty');
  });
});
