import { describe, expect, it } from 'vitest';
import { staffTokenFromQr, vehicleTokenFromQr } from './credentials.js';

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

describe('vehicleTokenFromQr', () => {
  const token = 'b'.repeat(32);
  it('reads vehicle codes and nothing else', () => {
    expect(vehicleTokenFromQr(`VTPV1.${token}`)).toBe(token);
    expect(vehicleTokenFromQr(`VTPS1.${token}`)).toBeNull();
    expect(vehicleTokenFromQr(`VTP1.${token}`)).toBeNull();
    expect(vehicleTokenFromQr('VTPV1.x')).toBeNull();
  });
});
