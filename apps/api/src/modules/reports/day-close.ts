import {
  negateAmount,
  type Currency,
  type DayCloseSplit,
  type DayCloseTrip,
  type DayCloseUnit,
  type SplitRule,
} from '@vtp/shared-types';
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
  rule: SplitRule | null = null,
  advances: Amounts = [],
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
    advances: mergeAmounts(advances),
    split: rule && who.vehicleId ? splitNet(net, rule, trips.length > 0, advances) : null,
  };
}

const toCents = (amount: string) => BigInt(Math.round(Number(amount) * 100));
const fromCents = (cents: bigint) => {
  const abs = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
};

/**
 * Shares the day's net between owner and driver (ADR-327).
 * - `percent`: the owner gets their share of a positive net; the driver the rest. A loss stays
 *   with the owner (the driver is not charged for it).
 * - `quota`: the owner gets the daily quota in its currency on a day the vehicle ran (even if the
 *   net is short: the driver then ends negative and owes the difference); the driver keeps the
 *   rest of the net, and all of any other currency.
 * Nothing is converted between currencies.
 */
export function splitNet(
  net: Amounts,
  rule: SplitRule,
  ran: boolean,
  advances: Amounts = [],
): DayCloseSplit {
  const owner = new Map<Currency, bigint>();
  const driver = new Map<Currency, bigint>();
  for (const { currency, amount } of net) {
    const cents = toCents(amount);
    if (rule.mode === 'percent') {
      const pct = toCents(rule.ownerPercent ?? '0'); // hundredths of a percent
      const drivers = cents > 0n ? (cents * (10_000n - pct) + 5_000n) / 10_000n : 0n;
      driver.set(currency, drivers);
      owner.set(currency, cents - drivers);
    } else {
      driver.set(currency, cents);
    }
  }
  if (rule.mode === 'quota' && ran && rule.quotaCurrency && rule.quotaAmount) {
    const quota = toCents(rule.quotaAmount);
    owner.set(rule.quotaCurrency, (owner.get(rule.quotaCurrency) ?? 0n) + quota);
    driver.set(rule.quotaCurrency, (driver.get(rule.quotaCurrency) ?? 0n) - quota);
  }
  const list = (m: Map<Currency, bigint>): Amounts =>
    [...m.entries()]
      .filter(([, cents]) => cents !== 0n)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, cents]) => ({ currency, amount: fromCents(cents) }));
  // The advances already paid come off the driver's share.
  const balance = new Map(driver);
  for (const { currency, amount } of advances) {
    balance.set(currency, (balance.get(currency) ?? 0n) - toCents(amount));
  }
  const driverBalance = list(balance);
  return {
    rule,
    owner: list(owner),
    driver: list(driver),
    driverBalance,
    carried: [],
    accumulated: driverBalance,
    settledThrough: null,
    settlementId: null,
  };
}

/** Adds the balances carried from earlier days to the day's: `carried` and `accumulated`. */
export function withCarry(
  split: DayCloseSplit,
  carried: Amounts,
  settled: { id: string; throughDay: string } | null,
): DayCloseSplit {
  const nonZero = (rows: Amounts) => rows.filter((r) => Number(r.amount) !== 0);
  return {
    ...split,
    carried: nonZero(mergeAmounts(carried)),
    accumulated: nonZero(mergeAmounts(carried, split.driverBalance)),
    settledThrough: settled?.throughDay ?? null,
    settlementId: settled?.id ?? null,
  };
}
