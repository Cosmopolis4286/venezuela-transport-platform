import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ApiException } from '../../../common/errors/api.exception.js';
import type { AppConfigService } from '../../../config/app-config.service.js';

const logger = new Logger('PwnedPasswords');

/**
 * Whether a password is in known data breaches, with the k-anonymity range API of Have I Been
 * Pwned (ADR-350): only the first 5 characters of its SHA-1 leave the server, never the password.
 * It fails open: if the service is slow or down, the password is accepted, so sign-up never
 * depends on a third party.
 */
export async function isPwnedPassword(
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'vtp-api' },
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return false;
    const body = await response.text();
    return body.split('\n').some((line) => {
      const [candidate, count] = line.trim().split(':');
      // Padding rows come with a count of 0 and are not real breaches.
      return candidate === suffix && Number(count) > 0;
    });
  } catch (error) {
    logger.warn(`Pwned passwords check skipped: ${(error as Error).message}`);
    return false;
  }
}

/** Refuses a password that is in known data breaches (409 `PASSWORD_PWNED`); off in tests or by config. */
export async function assertNotPwned(config: AppConfigService, password: string): Promise<void> {
  if (!config.get('PWNED_PASSWORDS_CHECK') || config.get('NODE_ENV') === 'test') return;
  if (await isPwnedPassword(password)) {
    throw ApiException.conflict('This password appears in known data breaches', 'PASSWORD_PWNED');
  }
}
