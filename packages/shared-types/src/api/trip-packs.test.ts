import { describe, expect, it } from 'vitest';
import { nextMonday, tripPackExtensionProblem } from './trip-packs.js';

describe('nextMonday', () => {
  it('is the Monday after today, a week later when today is Monday', () => {
    expect(nextMonday('2026-12-04')).toBe('2026-12-07'); // Friday
    expect(nextMonday('2026-12-06')).toBe('2026-12-07'); // Sunday night still books Monday
    expect(nextMonday('2026-12-07')).toBe('2026-12-14'); // Monday
  });
});

describe('tripPackExtensionProblem', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const pack = (over: Partial<Parameters<typeof tripPackExtensionProblem>[0]>) => ({
    status: 'active' as const,
    remaining: 3,
    expiresAt: '2026-12-30T12:00:00Z',
    extendedAt: null,
    ...over,
  });

  it('allows an active pack with trips left, once', () => {
    expect(tripPackExtensionProblem(pack({}), now)).toBeNull();
    expect(tripPackExtensionProblem(pack({ extendedAt: '2026-12-01T00:00:00Z' }), now)).toBe(
      'PACK_ALREADY_EXTENDED',
    );
  });

  it('allows an expired pack only within a week of expiring', () => {
    const expired = (expiresAt: string) => pack({ status: 'expired', expiresAt });
    expect(tripPackExtensionProblem(expired('2026-12-22T12:00:01Z'), now)).toBeNull();
    expect(tripPackExtensionProblem(expired('2026-12-21T11:59:59Z'), now)).toBe(
      'PACK_NOT_EXTENDABLE',
    );
  });

  it('refuses packs with no trips left, unpaid or cancelled', () => {
    expect(tripPackExtensionProblem(pack({ remaining: 0 }), now)).toBe('PACK_NOT_EXTENDABLE');
    expect(
      tripPackExtensionProblem(pack({ status: 'pending_payment', expiresAt: null }), now),
    ).toBe('PACK_NOT_EXTENDABLE');
    expect(tripPackExtensionProblem(pack({ status: 'cancelled' }), now)).toBe(
      'PACK_NOT_EXTENDABLE',
    );
    expect(tripPackExtensionProblem(pack({ status: 'exhausted', remaining: 0 }), now)).toBe(
      'PACK_NOT_EXTENDABLE',
    );
  });
});
