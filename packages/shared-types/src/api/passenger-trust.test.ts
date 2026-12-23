import { describe, expect, it } from 'vitest';
import { cashRules, passengerTrustTier } from './passenger-trust.js';

describe('passengerTrustTier', () => {
  it('starts new, becomes regular after a boarded trip and trusted after five clean ones', () => {
    expect(passengerTrustTier({ completedTrips: 0, missedCash90d: 0 })).toBe('new');
    expect(passengerTrustTier({ completedTrips: 1, missedCash90d: 0 })).toBe('regular');
    expect(passengerTrustTier({ completedTrips: 5, missedCash90d: 0 })).toBe('trusted');
  });

  it('does not trust anyone with a recent no-show', () => {
    expect(passengerTrustTier({ completedTrips: 9, missedCash90d: 1 })).toBe('regular');
  });
});

describe('cashRules', () => {
  it('asks a new passenger for a verified phone and caps their seats', () => {
    expect(cashRules('new')).toEqual({ openLimit: 2, maxSeats: 2, needsVerifiedPhone: true });
  });

  it('lets a regular passenger reserve freely and a trusted one hold three', () => {
    expect(cashRules('regular')).toEqual({
      openLimit: 2,
      maxSeats: null,
      needsVerifiedPhone: false,
    });
    expect(cashRules('trusted').openLimit).toBe(3);
  });
});
