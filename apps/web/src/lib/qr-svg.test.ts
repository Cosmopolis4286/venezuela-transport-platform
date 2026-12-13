import { describe, expect, it } from 'vitest';
import { qrSvg } from './qr-svg';

describe('qrSvg', () => {
  it('draws a square code with a quiet zone, the same for the same text', () => {
    const a = qrSvg(`VTPV1.${'a'.repeat(32)}`);
    expect(a.size).toBeGreaterThan(8);
    expect(a.path.startsWith('M')).toBe(true);
    expect(a.path).toBe(qrSvg(`VTPV1.${'a'.repeat(32)}`).path);
    expect(qrSvg(`VTPV1.${'b'.repeat(32)}`).path).not.toBe(a.path);
    // Nothing is drawn inside the white margin.
    const coords = [...a.path.matchAll(/M(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(Math.min(...coords.flat())).toBeGreaterThanOrEqual(4);
  });
});
