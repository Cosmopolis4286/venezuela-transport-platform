import { negateAmount, type DayCloseTrip, type DayCloseUnit } from '@vtp/shared-types';
import { mergeAmounts, type Amounts } from './unit-profitability.js';

/** What the API knows of one trip of the day. */
export interface TripFigures {
  trip: DayCloseTrip;
  appSales: Amounts;
  cashExpected: Amounts;
  parcelsCollected: Amounts;
  parcelsPending: Amounts;
}

/**
 * One vehicle's day (ADR-318). The cash of a closed trip counts as the driver declared it; a trip
 * not closed yet counts what the system expects, so the figures are never short just because a
 * closing is still missing. Parcels only count once collected. Nothing is converted between
 * currencies: a cost in a currency nothing was earned in is a negative net in that currency.
 */
export function buildUnit(
  who: Pick<DayCloseUnit, 'vehicleId' | 'plate' | 'label'>,
  trips: TripFigures[],
  companyCosts: Amounts,
  sharedCosts: Amounts,
): DayCloseUnit {
  const cashCounted = mergeAmounts(
    ...trips.map((t) => (t.trip.closure ? t.trip.closure.declared : t.cashExpected)),
  );
  const appSales = mergeAmounts(...trips.map((t) => t.appSales));
  const parcelsCollected = mergeAmounts(...trips.map((t) => t.parcelsCollected));
  const income = mergeAmounts(appSales, cashCounted, parcelsCollected);
  const costs = mergeAmounts(companyCosts, sharedCosts);
  const net = mergeAmounts(
    income,
    costs.map((c) => ({ currency: c.currency, amount: negateAmount(c.amount) })),
  );
  return {
    ...who,
    trips: trips.map((t) => t.trip).sort((a, b) => a.departsAt.localeCompare(b.departsAt)),
    closedTrips: trips.filter((t) => t.trip.closure).length,
    appSales,
    cashExpected: mergeAmounts(...trips.map((t) => t.cashExpected)),
    cashCounted,
    parcelsCollected,
    parcelsPending: mergeAmounts(...trips.map((t) => t.parcelsPending)),
    companyCosts: mergeAmounts(companyCosts),
    sharedCosts: mergeAmounts(sharedCosts),
    income,
    costs,
    net,
    toReview: trips.filter((t) => t.trip.closure?.status === 'review').length,
  };
}
