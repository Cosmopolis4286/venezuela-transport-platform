import {
  FARE_SUGGESTION_MIN_TRIPS,
  type Currency,
  type FareSuggestion,
  type FareSuggestionReport,
} from '@vtp/shared-types';

/** A departure with shared costs, on a route that has kilometers. */
export interface CostedTrip {
  tripId: string;
  currency: Currency;
  cost: number;
  km: number;
}

export interface RouteForFares {
  routeId: string;
  routeName: string;
  distanceKm: string | null;
  /** Average paying passengers per departure over the period; null: no departure sold a seat. */
  averageSeats: number | null;
  /** The end-to-end fare today per currency. */
  currentFare: Partial<Record<Currency, string>>;
}

/**
 * Break-even fare per passenger (ADR-200): the shared cost per kilometer of the whole company,
 * times the route's kilometers, divided by the passengers it usually carries. No margin is added;
 * it is a floor the company can compare with its fare. Nothing is suggested before
 * `FARE_SUGGESTION_MIN_TRIPS` departures have shared costs, or for a route without kilometers or
 * sales.
 */
export function suggestFares(
  costed: readonly CostedTrip[],
  routes: readonly RouteForFares[],
  days: number,
): FareSuggestionReport {
  const perCurrency = new Map<Currency, { cost: number; km: number; trips: Set<string> }>();
  for (const trip of costed) {
    const entry = perCurrency.get(trip.currency) ?? { cost: 0, km: 0, trips: new Set<string>() };
    entry.cost += trip.cost;
    // A departure with costs in two currencies counts its kilometers once per currency.
    entry.km += trip.km;
    entry.trips.add(trip.tripId);
    perCurrency.set(trip.currency, entry);
  }
  const usable = [...perCurrency.entries()].filter(
    ([, entry]) => entry.trips.size >= FARE_SUGGESTION_MIN_TRIPS && entry.km > 0,
  );
  const missing: FareSuggestionReport['missing'] = [];
  const suggestions: FareSuggestion[] = [];
  for (const route of routes) {
    if (!route.distanceKm) {
      missing.push({ routeId: route.routeId, routeName: route.routeName, reason: 'no_km' });
      continue;
    }
    if (!route.averageSeats) {
      missing.push({ routeId: route.routeId, routeName: route.routeName, reason: 'no_sales' });
      continue;
    }
    for (const [currency, entry] of usable) {
      const costPerKm = entry.cost / entry.km;
      const breakEven = (costPerKm * Number(route.distanceKm)) / route.averageSeats;
      suggestions.push({
        routeId: route.routeId,
        routeName: route.routeName,
        distanceKm: route.distanceKm,
        currency,
        costPerKm: costPerKm.toFixed(3),
        averageSeats: route.averageSeats.toFixed(1),
        breakEvenFare: breakEven.toFixed(2),
        currentFare: route.currentFare[currency] ?? null,
      });
    }
  }
  const trips = new Set(costed.map((c) => c.tripId));
  return { days, tripsWithCosts: trips.size, missing, suggestions };
}
