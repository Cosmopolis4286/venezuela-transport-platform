import { describe, expect, it } from 'vitest';
import { staffTokenFromQr } from './credentials.js';

describe('staffTokenFromQr', () => {
  const token = 'a'.repeat(32);
  it('reads staff codes and nothing else', () => {
    expect(staffTokenFromQr(`VTPS1.${token}`)).toBe(token);
    expect(staffTokenFromQr(`  VTPS1.${token} `)).toBe(token);
    expect(staffTokenFromQr(`VTP1.${token}`)).toBeNull();
    expect(staffTokenFromQr('VTPS1.short')).toBeNull();
    expect(staffTokenFromQr(token)).toBeNull();
  });
});
