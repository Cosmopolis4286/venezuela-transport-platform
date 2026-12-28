import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isPwnedPassword } from './pwned-passwords.js';

const sha1 = (value: string) => createHash('sha1').update(value).digest('hex').toUpperCase();

const answer = (body: string, ok = true) =>
  (async () => new Response(body, { status: ok ? 200 : 503 })) as unknown as typeof fetch;

describe('isPwnedPassword', () => {
  it('asks with the first five characters only and finds the password in the answer', async () => {
    const hash = sha1('password123');
    let asked = '';
    const fetcher = (async (url: string) => {
      asked = url;
      return new Response(`0000000000000000000000000000000000A:2\n${hash.slice(5)}:9000\n`);
    }) as unknown as typeof fetch;
    expect(await isPwnedPassword('password123', fetcher)).toBe(true);
    expect(asked).toBe(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`);
    expect(asked).not.toContain(hash.slice(5));
  });

  it('accepts a password that is not listed or only appears as padding', async () => {
    const hash = sha1('una-clave-larga-y-rara-2026');
    expect(await isPwnedPassword('una-clave-larga-y-rara-2026', answer('ABC:3\n'))).toBe(false);
    expect(
      await isPwnedPassword('una-clave-larga-y-rara-2026', answer(`${hash.slice(5)}:0\n`)),
    ).toBe(false);
  });

  it('fails open when the service is down or broken', async () => {
    expect(await isPwnedPassword('x', answer('', false))).toBe(false);
    const broken = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await isPwnedPassword('x', broken)).toBe(false);
  });
});
