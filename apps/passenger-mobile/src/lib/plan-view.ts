import type { TripPlan } from '@vtp/shared-types';

/** How the plans are ordered: the API's order is by arrival. */
export const PLAN_SORTS = ['arrival', 'fastest', 'cheapest', 'fewest_changes'] as const;
export type PlanSort = (typeof PLAN_SORTS)[number];

const price = (p: TripPlan) => (p.price ? Number(p.price.min) : Infinity);

/** A new list in the order asked; ties keep the order of arrival. */
export function sortPlans(plans: TripPlan[], by: PlanSort): TripPlan[] {
  const key: Record<PlanSort, (p: TripPlan) => number> = {
    arrival: () => 0,
    fastest: (p) => p.totalMinutes,
    cheapest: price,
    fewest_changes: (p) => p.changes * 100_000 + p.totalMinutes,
  };
  return plans
    .map((plan, index) => ({ plan, index }))
    .sort((a, b) => key[by](a.plan) - key[by](b.plan) || a.index - b.index)
    .map(({ plan }) => plan);
}
