import { describe, expect, it } from 'vitest';
import type { TripPlan } from './plans.js';
import { sortPlans } from './plans.js';

const plan = (id: string, totalMinutes: number, min: string | null, changes: number): TripPlan =>
  ({
    id,
    totalMinutes,
    changes,
    price: min ? { currency: 'USD', min, max: min } : null,
  }) as TripPlan;

const plans = [
  plan('a', 280, '9.50', 1),
  plan('b', 240, '12.00', 0),
  plan('c', 340, '7.00', 2),
  plan('d', 300, null, 1),
];

describe('sortPlans', () => {
  it('keeps the arrival order by default and does not change the list', () => {
    expect(sortPlans(plans, 'arrival').map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(plans.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts the quickest, cheapest or simplest first; unpriced ones last', () => {
    expect(sortPlans(plans, 'fastest').map((p) => p.id)).toEqual(['b', 'a', 'd', 'c']);
    expect(sortPlans(plans, 'cheapest').map((p) => p.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(sortPlans(plans, 'fewest_changes').map((p) => p.id)).toEqual(['b', 'a', 'd', 'c']);
  });
});
