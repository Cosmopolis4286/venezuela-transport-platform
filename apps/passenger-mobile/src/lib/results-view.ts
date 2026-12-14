import type { Departure } from '@vtp/shared-types';

/** Parts of the day a departure can leave in (Venezuelan time). */
export const DAY_SLOTS = ['dawn', 'morning', 'afternoon', 'night'] as const;
export type DaySlot = (typeof DAY_SLOTS)[number];

export const SORTS = ['early', 'price', 'fast'] as const;
export type Sort = (typeof SORTS)[number];

export function slotOfHour(hour: number): DaySlot {
  return hour < 6 ? 'dawn' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'night';
}

const price = (d: Departure) => (d.fare ? Number(d.fare.amount) : Number.POSITIVE_INFINITY);

/** A sorted copy: earliest, cheapest (no price last) or shortest. Ties go to the earlier one. */
export function sortDepartures(list: Departure[], sort: Sort): Departure[] {
  const byTime = (a: Departure, b: Departure) => a.departsAt.localeCompare(b.departsAt);
  return [...list].sort((a, b) => {
    if (sort === 'price') return price(a) - price(b) || byTime(a, b);
    if (sort === 'fast') return a.durationMinutes - b.durationMinutes || byTime(a, b);
    return byTime(a, b);
  });
}
