import type { Currency, StopSummary, TransportMode } from './network.js';

/**
 * The official fare (the one the municipality sets) of a stretch, in US$ and per vehicle type
 * (ADR-060). It is shown to the passenger next to each line's price and flags the lines that
 * charge more; it never blocks a sale.
 */
export interface OfficialFare {
  id: string;
  /** The two ends of the stretch; it applies in both directions. */
  stops: [StopSummary, StopSummary];
  mode: TransportMode;
  /** US$ with two places, e.g. `"2.30"`. */
  amount: string;
  /** Where it comes from, e.g. "Ordenanza de la alcaldía, noviembre 2026". */
  note: string | null;
  updatedAt: string;
}

/** `PUT /admin/official-fares`: sets (or replaces) the official fare of a stretch and mode. */
export interface SetOfficialFareRequest {
  stopIds: [string, string];
  mode: TransportMode;
  amount: string;
  note?: string;
}

/** A line charging more than the official fare: `GET /admin/official-fares/above`. */
export interface OfficialFareViolation {
  organization: { id: string; name: string };
  route: { id: string; name: string };
  from: StopSummary;
  to: StopSummary;
  fare: { amount: string; currency: Currency };
  /** What the line charges, in US$ at the BCV rate of the day (null: no rate to compare). */
  fareUsd: string | null;
  officialAmount: string;
}

/** What the company sees next to its route fares (`Route.officialFares`). */
export interface RouteOfficialFare {
  fromStopId: string;
  toStopId: string;
  /** US$ */
  amount: string;
  /** The route's fare for this pair is above it. */
  above: boolean;
}

const cents = (value: string): bigint => {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
};

const fromCents = (value: bigint): string =>
  `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;

/**
 * A fare in US$ (two places): US$ as it is, bolívares divided by the BCV rate (`vesPerUsd`,
 * up to six places) and rounded half up. Null without a rate for a bolívar fare.
 */
export function fareInUsd(
  amount: string,
  currency: Currency,
  vesPerUsd: string | null,
): string | null {
  if (currency === 'USD') return fromCents(cents(amount));
  if (!vesPerUsd) return null;
  const [whole = '0', fraction = ''] = vesPerUsd.split('.');
  const rate = BigInt(whole) * 1_000_000n + BigInt((fraction + '000000').slice(0, 6));
  if (rate === 0n) return null;
  return fromCents((cents(amount) * 1_000_000n * 2n + rate) / (2n * rate));
}

/**
 * Whether a fare is above the official one. A bolívar fare moves with the BCV every day, so a
 * difference of one cent from rounding is not "above".
 */
export function aboveOfficial(fareUsd: string | null, official: string): boolean {
  return fareUsd !== null && cents(fareUsd) > cents(official) + 1n;
}

/** Both directions of a stretch share one official fare: the stops in a fixed order. */
export function stretchKey(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** A line's stretch fare this far (in percent) from the official one must be confirmed to save. */
export const FARE_CONFIRM_MARGIN_PERCENT = 50;

/**
 * Whether a fare in US$ is more than `FARE_CONFIRM_MARGIN_PERCENT` above or below the official
 * one (a typing slip such as 0.20 for 20, or a fare far from what the municipality sets).
 * `false` without a fare to compare.
 */
export function farFromOfficial(fareUsd: string | null, officialUsd: string): boolean {
  if (fareUsd === null) return false;
  const fare = cents(fareUsd);
  const official = cents(officialUsd);
  if (official <= 0n) return false;
  const gap = fare > official ? fare - official : official - fare;
  return gap * 100n > official * BigInt(FARE_CONFIRM_MARGIN_PERCENT);
}
