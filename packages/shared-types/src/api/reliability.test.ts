import { describe, expect, it } from 'vitest';
import { computeReliability, reliabilityLevel } from './reliability.js';

describe('computeReliability', () => {
  it('shows no percentage with too few departures', () => {
    const r = computeReliability({ trips: 4, completed: 4, cancelled: 0 });
    expect(r.rate).toBeNull();
    expect(r.level).toBeNull();
    expect(r.trips).toBe(4);
  });

  it('counts what neither ran nor was cancelled as missed', () => {
    const r = computeReliability({ trips: 10, completed: 7, cancelled: 2 });
    expect(r).toMatchObject({ rate: 70, missed: 1, level: 'medium' });
  });

  it('draws the level lines at 90 and 70', () => {
    expect(reliabilityLevel(100)).toBe('high');
    expect(reliabilityLevel(90)).toBe('high');
    expect(reliabilityLevel(89)).toBe('medium');
    expect(reliabilityLevel(70)).toBe('medium');
    expect(reliabilityLevel(69)).toBe('low');
  });
});
