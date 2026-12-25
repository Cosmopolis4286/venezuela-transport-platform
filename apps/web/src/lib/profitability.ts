import type { Currency, FareSuggestion, TripProfitability } from '@vtp/shared-types';

type Money = { currency: Currency; amount: string };

const cents = (amount: string) => Math.round(Number(amount) * 100);

/** Adds money lists per currency (USD first), in whole cents. */
export function sumMoney(lists: readonly (readonly Money[])[]): Money[] {
  const sums = new Map<Currency, number>();
  for (const list of lists) {
    for (const m of list) sums.set(m.currency, (sums.get(m.currency) ?? 0) + cents(m.amount));
  }
  return [...sums]
    .map(([currency, total]) => ({ currency, amount: (total / 100).toFixed(2) }))
    .sort((a, b) => Number(b.currency === 'USD') - Number(a.currency === 'USD'));
}

export interface ProfitabilityTotals {
  trips: number;
  withCosts: number;
  atLoss: number;
  earned: Money[];
  sharedCosts: Money[];
  /** Only departures that shared costs: without them there is no result to speak of. */
  net: Money[];
}

export function totals(trips: readonly TripProfitability[]): ProfitabilityTotals {
  return {
    trips: trips.length,
    withCosts: trips.filter((t) => t.sharedCosts.length > 0).length,
    atLoss: trips.filter((t) => t.atLoss).length,
    earned: sumMoney(trips.map((t) => t.earned)),
    sharedCosts: sumMoney(trips.map((t) => t.sharedCosts)),
    net: sumMoney(trips.map((t) => t.net)),
  };
}

export type TripView = 'all' | 'loss' | 'costs';

export function filterTrips(trips: readonly TripProfitability[], view: TripView) {
  if (view === 'loss') return trips.filter((t) => t.atLoss);
  if (view === 'costs') return trips.filter((t) => t.sharedCosts.length > 0);
  return [...trips];
}

/** Today's end-to-end fare is below the one that covers the shared costs. */
export function fareBelowBreakEven(s: Pick<FareSuggestion, 'currentFare' | 'breakEvenFare'>) {
  return s.currentFare !== null && cents(s.currentFare) < cents(s.breakEvenFare);
}
