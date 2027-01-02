import type { TripSummary } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { needsAssignment } from './needs-assignment';

const trip = (over: Partial<TripSummary>) =>
  ({
    vehicle: { id: 'v' },
    driver: { id: 'd' },
    departedAt: null,
    cancellation: null,
    ...over,
  }) as TripSummary;

describe('needsAssignment', () => {
  it('flags a trip still to leave without vehicle or driver', () => {
    expect(needsAssignment(trip({ vehicle: null }))).toBe(true);
    expect(needsAssignment(trip({ driver: null }))).toBe(true);
  });
  it('ignores assigned, departed and cancelled trips', () => {
    expect(needsAssignment(trip({}))).toBe(false);
    expect(needsAssignment(trip({ vehicle: null, departedAt: '2026-01-01T10:00:00Z' }))).toBe(
      false,
    );
    expect(needsAssignment(trip({ driver: null, cancellation: { reason: 'x', at: 'y' } }))).toBe(
      false,
    );
  });
});
