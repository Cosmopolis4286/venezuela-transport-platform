import { useState } from 'react';

/** Long lists show this many at first; a phone with little memory draws 20 cards, not 200. */
export const PAGE_SIZE = 20;

/** The items to draw now, and whether more are hidden. */
export function pageOf<T>(items: readonly T[], shown: number): { visible: T[]; hidden: number } {
  return { visible: items.slice(0, shown), hidden: Math.max(0, items.length - shown) };
}

export function useShowMore<T>(items: readonly T[] | undefined) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const { visible, hidden } = pageOf(items ?? [], shown);
  return { visible, hidden, more: () => setShown((n) => n + PAGE_SIZE) };
}
