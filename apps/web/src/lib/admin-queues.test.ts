import { describe, expect, it } from 'vitest';
import { deltaLabel, waitLabel } from './admin-queues';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

describe('waitLabel', () => {
  it('says minutes under an hour, then hours, then days', () => {
    expect(waitLabel(ago(0.005), NOW)).toBe('menos de 1 min');
    expect(waitLabel(ago(0.2), NOW)).toBe('12 min');
    expect(waitLabel(ago(5.9), NOW)).toBe('5 h');
    expect(waitLabel(ago(24), NOW)).toBe('1 día');
    expect(waitLabel(ago(75), NOW)).toBe('3 días');
  });
});

describe('deltaLabel', () => {
  it('compares with yesterday at the same hour', () => {
    expect(deltaLabel(12, 10)).toBe('+20 % frente a ayer a esta hora');
    expect(deltaLabel(5, 10)).toBe('−50 % frente a ayer a esta hora');
    expect(deltaLabel(10, 10)).toBe('igual que ayer a esta hora');
  });
  it('has nothing to compare when yesterday was empty', () => {
    expect(deltaLabel(0, 0)).toBeNull();
    expect(deltaLabel(3, 0)).toBe('ayer, a esta hora: 0');
  });
});
