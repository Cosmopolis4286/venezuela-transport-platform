import { describe, expect, it } from 'vitest';
import { SEALED_PREFIX, openWith, sealWith } from './sealed-text-core';

const key = new Uint8Array(32).fill(7);
const nonce = new Uint8Array(12).fill(3);

describe('sealed text', () => {
  it('seals and opens', () => {
    const json = JSON.stringify({ pin: '1234', name: 'María Pérez' });
    const sealed = sealWith(key, nonce, json);
    expect(sealed.startsWith(SEALED_PREFIX)).toBe(true);
    expect(sealed).not.toContain('1234');
    expect(sealed).not.toContain('Mar');
    expect(openWith(key, sealed)).toBe(json);
  });

  it('does not open with another key or after a change', () => {
    const sealed = sealWith(key, nonce, '{"a":1}');
    expect(openWith(new Uint8Array(32).fill(8), sealed)).toBeNull();
    const last = sealed.slice(-1) === '0' ? '1' : '0';
    expect(openWith(key, sealed.slice(0, -1) + last)).toBeNull();
    expect(openWith(key, SEALED_PREFIX + 'zz')).toBeNull();
    expect(openWith(key, SEALED_PREFIX)).toBeNull();
  });

  it('uses a different nonce each time, so equal files look different', () => {
    const other = new Uint8Array(12).fill(4);
    expect(sealWith(key, nonce, '{}')).not.toBe(sealWith(key, other, '{}'));
  });

  it('still reads older unencrypted JSON files, and nothing else', () => {
    expect(openWith(key, '{"bookings":[]}')).toBe('{"bookings":[]}');
    expect(openWith(key, '  [1,2]')).toBe('  [1,2]');
    expect(openWith(key, 'garbage')).toBeNull();
    expect(openWith(key, '')).toBeNull();
  });
});
