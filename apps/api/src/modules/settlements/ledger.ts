import {
  defaultPayee,
  type Currency,
  type IndependentCommission,
  type PaymentCollection,
  type RefundTier,
  type SaleMethod,
  type SettlementPolicy,
} from '@vtp/shared-types';
import { and, count, eq } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { driverLevels, driverLevelStatus } from '../driver-levels/driver-levels.schema.js';
import { discountedRate } from '../driver-levels/levels.js';
import { bookingPassengers, bookings, trips } from '../bookings/bookings.schema.js';
import { operatingZones, routes, stops } from '../network/network.schema.js';
import { fromScaled, toScaled } from '../payments/money.js';
import { applyDueSettings } from './scheduled-settings.js';
import { tourismBookings, tourismDepartures, tourismItems } from '../tourism/tourism.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import { organizationPolicies, platformSettings, settlementEntries } from './settlements.schema.js';

/** Rounds `numerator / denominator` half up (both non-negative). */
const divideRounded = (numerator: bigint, denominator: bigint) =>
  (numerator * 2n + denominator) / (denominator * 2n);

/**
 * Commission on `gross` at `rate` percent, rounded half up to cents; the operator earns the rest.
 * Integer arithmetic only: cents × basis points / 10 000.
 */
export function splitFare(gross: string, rate: string): { commission: string; earned: string } {
  const cents = toScaled(gross, 2);
  const commission = divideRounded(cents * toScaled(rate, 2), 10_000n);
  return { commission: fromScaled(commission, 2), earned: fromScaled(cents - commission, 2) };
}

/**
 * The service fee the passenger pays on top of `fares` at `rate` percent (ADR-029), rounded half
 * up to cents, and the total charged.
 */
export function withServiceFee(fares: string, rate: string): { fee: string; total: string } {
  const { commission } = splitFare(fares, rate);
  return { fee: commission, total: fromScaled(toScaled(fares, 2) + toScaled(commission, 2), 2) };
}

/** `amount × part / whole`, rounded half up to cents (e.g. the fare share of a payment). */
export function shareOf(amount: string, part: string, whole: string): string {
  const total = toScaled(whole, 2);
  if (total === 0n) return fromScaled(0n, 2);
  return fromScaled(divideRounded(toScaled(amount, 2) * toScaled(part, 2), total), 2);
}

/** `percent` (whole number) of `amount`, rounded half up to cents. */
export function percentOf(amount: string, percent: number): string {
  return fromScaled(divideRounded(toScaled(amount, 2) * BigInt(percent), 100n), 2);
}

/**
 * What a cancellation takes back from the ledger when `refund` (fare currency) goes back to the
 * passenger. The platform keeps its commission (ADR-025): the refund comes out of what the
 * operator earned, and only the part beyond that (a refund close to 100 %) out of the commission.
 */
export function splitRefund(
  refund: string,
  earned: string,
): { fromEarned: string; fromCommission: string } {
  const total = toScaled(refund, 2);
  const fromEarned = total < toScaled(earned, 2) ? total : toScaled(earned, 2);
  return {
    fromEarned: fromScaled(fromEarned, 2),
    fromCommission: fromScaled(total - fromEarned, 2),
  };
}

/**
 * What a trip paid with a pack earns at most (ADR-028): the operator's fare, but no more than the
 * pack's cap per trip × `trips` when it has one in the same currency.
 */
async function packCapped(
  tx: Transaction,
  tripPackId: string | null,
  gross: string,
  currency: Currency,
  trips: number,
): Promise<string> {
  if (!tripPackId) return gross;
  const [pack] = await tx
    .select({ maxFare: tripPacks.maxFare, currency: tripPacks.currency })
    .from(tripPacks)
    .where(eq(tripPacks.id, tripPackId));
  if (!pack?.maxFare || pack.currency !== currency) return gross;
  const cap = toScaled(pack.maxFare, 2) * BigInt(trips);
  return toScaled(gross, 2) > cap ? fromScaled(cap, 2) : gross;
}

/** `"8.5"` → `"8.50"`. */
export const normalizeRate = (rate: string) => fromScaled(toScaled(rate, 2), 2);

/** The platform's defaults merged with the operator's own values. */
export async function policyFor(
  db: Database | Transaction,
  organizationId: string,
): Promise<
  SettlementPolicy & {
    commissionOverride: string | null;
    refundTiersOverride: RefundTier[] | null;
    paymentCollection: PaymentCollection;
    acceptsTripPacks: boolean;
  }
> {
  // A change scheduled for a date that has come applies before anything is priced (ADR-068).
  await applyDueSettings(db);
  const [platform] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1));
  if (!platform) throw new Error('platform_settings has no row: run the migrations');
  const [own] = await db
    .select()
    .from(organizationPolicies)
    .where(eq(organizationPolicies.organizationId, organizationId));
  return {
    commissionRate: own?.commissionRate ?? platform.commissionRate,
    refundTiers: own?.refundTiers ?? platform.refundTiers,
    suburbanRefundTiers: platform.suburbanRefundTiers,
    rideCancellation: {
      freeMinutes: platform.rideFreeCancelMinutes,
      feePercent: platform.rideCancelFeePercent,
    },
    commissionOverride: own?.commissionRate ?? null,
    refundTiersOverride: own?.refundTiers ?? null,
    paymentCollection: own?.paymentCollection ?? 'platform',
    acceptsTripPacks: own?.acceptsTripPacks ?? false,
  };
}

/**
 * The commission for a sale: the company's own rate, else the rate of the zone where the
 * passenger boards (ADR-028), else the platform's.
 */
export async function commissionFor(
  db: Database | Transaction,
  organizationId: string,
  boardingStopId: string,
): Promise<string> {
  const policy = await policyFor(db, organizationId);
  if (policy.commissionOverride !== null) return policy.commissionOverride;
  const [zone] = await db
    .select({ rate: operatingZones.commissionRate })
    .from(stops)
    .innerJoin(operatingZones, eq(operatingZones.id, stops.zoneId))
    .where(eq(stops.id, boardingStopId));
  return zone?.rate ?? policy.commissionRate;
}

/**
 * Writes what a booking that was just confirmed earns its operator, with the commission in force
 * now, and who received the money. Runs inside the confirming transaction; a second call for the
 * same booking does nothing.
 */
export async function recordEarning(
  tx: Transaction,
  bookingId: string,
  collectedBy: PaymentCollection = 'platform',
  /** How it was paid (ADR-194). */
  paymentMethod: SaleMethod | null = null,
): Promise<void> {
  const [row] = await tx
    .select({
      organizationId: trips.organizationId,
      gross: bookings.totalAmount,
      currency: bookings.currency,
      fromStopId: bookings.fromStopId,
      serviceFee: bookings.serviceFee,
      serviceFeeRate: bookings.serviceFeeRate,
      scope: routes.scope,
      payeeOverride: routes.payeeOverride,
      tripPackId: bookings.tripPackId,
    })
    .from(bookings)
    .innerJoin(trips, eq(trips.id, bookings.tripId))
    .innerJoin(routes, eq(routes.id, trips.routeId))
    .where(eq(bookings.id, bookingId));
  if (!row) throw new Error(`Booking ${bookingId} not found`);
  const [seats] = await tx
    .select({ n: count() })
    .from(bookingPassengers)
    .where(and(eq(bookingPassengers.bookingId, bookingId), eq(bookingPassengers.active, true)));
  // A trip paid with a pack earns at most the pack's cap per trip (ADR-035).
  const gross = await packCapped(tx, row.tripPackId, row.gross, row.currency, seats?.n ?? 0);
  // Since ADR-029 the commission is the service fee the passenger paid on top of the fares:
  // the operator earns its fares in full. Older bookings had it taken out of the fare.
  const surcharge =
    row.serviceFee !== null && row.serviceFeeRate !== null
      ? {
          commissionRate: row.serviceFeeRate,
          commission: row.serviceFee,
          earned: fromScaled(toScaled(gross, 2) - toScaled(row.serviceFee, 2), 2),
        }
      : null;
  const commissionRate =
    surcharge?.commissionRate ??
    normalizeRate(await commissionFor(tx, row.organizationId, row.fromStopId));
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: row.organizationId,
      bookingId,
      collectedBy,
      paymentMethod,
      // A route paid to drivers (ADR-030) owes its fares to the trip's driver, when the platform
      // holds the money; when the operator collects, it pays its own drivers.
      payee:
        collectedBy === 'platform' && (row.payeeOverride ?? defaultPayee(row.scope)) === 'driver'
          ? 'driver'
          : 'organization',
      seats: seats?.n ?? 0,
      currency: row.currency,
      gross,
      commissionRate,
      ...(surcharge
        ? { commission: surcharge.commission, earned: surcharge.earned }
        : splitFare(gross, commissionRate)),
    })
    .onConflictDoNothing({ target: [settlementEntries.bookingId, settlementEntries.kind] });
}

/**
 * Takes a cancelled booking's refund out of the ledger (negative amounts), inside the cancelling
 * transaction. Bookings paid before the ledger existed have no entry and are left alone.
 */
export async function recordCancellation(
  tx: Transaction,
  bookingId: string,
  fareRefund: string,
  /**
   * The operator cancelled the departure: the whole refund comes out of what it earned, and the
   * platform keeps its commission even on a full refund.
   */
  operatorCancelled = false,
  /** The share of the service fee that goes back with the fares (ADR-328): the platform's. */
  feeRefund = '0.00',
): Promise<void> {
  const [earning] = await tx
    .select()
    .from(settlementEntries)
    .where(and(eq(settlementEntries.bookingId, bookingId), eq(settlementEntries.kind, 'booking')));
  if (!earning) return;
  const split = operatorCancelled
    ? { fromEarned: fareRefund, fromCommission: '0.00' }
    : splitRefund(fareRefund, earning.earned);
  const fromEarned = split.fromEarned;
  const fromCommission = fromScaled(toScaled(split.fromCommission, 2) + toScaled(feeRefund, 2), 2);
  const negative = (amount: string) => (toScaled(amount, 2) === 0n ? '0.00' : `-${amount}`);
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: earning.organizationId,
      bookingId,
      kind: 'cancellation',
      collectedBy: earning.collectedBy,
      // The refund is valued like its sale (ADR-194).
      paymentMethod: earning.paymentMethod,
      vesPerUsd: earning.vesPerUsd,
      payee: earning.payee,
      seats: -earning.seats,
      currency: earning.currency,
      gross: negative(fromScaled(toScaled(fareRefund, 2) + toScaled(feeRefund, 2), 2)),
      commissionRate: earning.commissionRate,
      commission: negative(fromCommission),
      earned: negative(fromEarned),
    })
    .onConflictDoNothing({ target: [settlementEntries.bookingId, settlementEntries.kind] });
}

/**
 * Undoes all of a booking's earning: a trip paid with a pack that went back to the pack (ADR-028).
 * Nothing was refunded in money, so the platform's commission goes back too.
 */
export async function reverseEarning(tx: Transaction, bookingId: string): Promise<void> {
  const [earning] = await tx
    .select()
    .from(settlementEntries)
    .where(and(eq(settlementEntries.bookingId, bookingId), eq(settlementEntries.kind, 'booking')));
  if (!earning) return;
  const negative = (amount: string) => (toScaled(amount, 2) === 0n ? '0.00' : `-${amount}`);
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: earning.organizationId,
      bookingId,
      kind: 'cancellation',
      collectedBy: earning.collectedBy,
      seats: -earning.seats,
      currency: earning.currency,
      gross: negative(earning.gross),
      commissionRate: earning.commissionRate,
      commission: negative(earning.commission),
      earned: negative(earning.earned),
    })
    .onConflictDoNothing({ target: [settlementEntries.bookingId, settlementEntries.kind] });
}

/**
 * What a taxi or motorcycle ride paid with a trip pack earns its line, when the ride is completed
 * (ADR-028): the line's fixed fare for the stretch (no commission, ADR-029). The platform collected
 * the pack. Once per ride.
 */
export async function recordRideEarning(
  tx: Transaction,
  ride: {
    id: string;
    organizationId: string;
    passengers: number;
    fareAmount: string;
    fareCurrency: Currency;
    tripPackId: string | null;
  },
  /** `driver` on a line the platform runs: the independent driver earns the fare (ADR-039). */
  payee: 'organization' | 'driver' = 'organization',
  /** The independent drivers' commission (ADR-045), taken from the fare credited to the driver. */
  commissionRate = '0.00',
): Promise<void> {
  // The platform earns from the pack's price, not from the line (ADR-029): the line gets its fare.
  const gross = await packCapped(
    tx,
    ride.tripPackId,
    ride.fareAmount,
    ride.fareCurrency,
    ride.passengers,
  );
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: ride.organizationId,
      taxiRideId: ride.id,
      collectedBy: 'platform',
      // Rides are paid with a pack here; cash rides only leave a commission (ADR-194).
      paymentMethod: 'trip_pack',
      payee,
      seats: ride.passengers,
      currency: ride.fareCurrency,
      gross,
      commissionRate,
      ...splitFare(gross, commissionRate),
    })
    .onConflictDoNothing({
      target: [
        settlementEntries.taxiRideId,
        settlementEntries.kind,
        settlementEntries.organizationId,
      ],
    });
}

/**
 * A late-cancellation fee the driver of the passenger's next ride collected in cash: the line
 * that went out earns all of it. When another line collected it, that line owes it
 * to the platform (collected by the operator, nothing earned) and the platform pays the first.
 * Once per fee (its cancelled ride).
 */
export async function recordRideFee(
  tx: Transaction,
  fee: {
    cancelledRideId: string;
    organizationId: string;
    amount: string;
    currency: Currency;
  },
  collectingOrganizationId: string,
): Promise<void> {
  // Since ADR-029 operators pay no commission: the line that went out gets the whole fee.
  const sameLine = collectingOrganizationId === fee.organizationId;
  const common = {
    taxiRideId: fee.cancelledRideId,
    kind: 'ride_cancellation_fee' as const,
    // Paid in cash to the driver of the passenger's next ride (ADR-194).
    paymentMethod: 'cash' as const,
    seats: 0,
    currency: fee.currency,
    gross: fee.amount,
  };
  const values = [
    {
      ...common,
      organizationId: fee.organizationId,
      collectedBy: sameLine ? ('operator' as const) : ('platform' as const),
      commissionRate: '0.00',
      commission: '0.00',
      earned: fee.amount,
    },
    ...(sameLine
      ? []
      : [
          {
            ...common,
            organizationId: collectingOrganizationId,
            collectedBy: 'operator' as const,
            commissionRate: '0.00',
            commission: '0.00',
            earned: '0.00',
          },
        ]),
  ];
  await tx
    .insert(settlementEntries)
    .values(values)
    .onConflictDoNothing({
      target: [
        settlementEntries.taxiRideId,
        settlementEntries.kind,
        settlementEntries.organizationId,
      ],
    });
}

/**
 * The independent drivers' commission in force at `at` (ADR-045): an announced change applies
 * from its date.
 */
export async function independentCommissionAt(
  db: Database | Transaction,
  at = new Date(),
): Promise<string> {
  const [platform] = await db
    .select({
      rate: platformSettings.independentCommissionRate,
      next: platformSettings.independentCommissionNextRate,
      from: platformSettings.independentCommissionNextFrom,
    })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1));
  if (!platform) return '0.00';
  return platform.next !== null && platform.from !== null && platform.from <= at
    ? platform.next
    : platform.rate;
}

/**
 * The commission on an independent driver's ride paid in cash (ADR-045): the driver collected the
 * fare, so the entry is what they owe the platform (`earned` negative). Once per ride; nothing
 * at a 0 % rate.
 */
export async function recordRideCommission(
  tx: Transaction,
  ride: {
    id: string;
    organizationId: string;
    passengers: number;
    fareAmount: string;
    fareCurrency: Currency;
  },
  commissionRate: string,
): Promise<void> {
  const { commission } = splitFare(ride.fareAmount, commissionRate);
  if (toScaled(commission, 2) === 0n) return;
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: ride.organizationId,
      taxiRideId: ride.id,
      kind: 'ride_commission',
      collectedBy: 'operator',
      paymentMethod: 'cash',
      payee: 'driver',
      seats: ride.passengers,
      currency: ride.fareCurrency,
      gross: ride.fareAmount,
      commissionRate,
      commission,
      earned: fromScaled(-toScaled(commission, 2), 2),
    })
    .onConflictDoNothing({
      target: [
        settlementEntries.taxiRideId,
        settlementEntries.kind,
        settlementEntries.organizationId,
      ],
    });
}

/**
 * What an independent driver owes the platform for giving back a stretch ride late (ADR-083): a
 * debt like an unpaid commission, once per ride.
 */
export async function recordDriverPenalty(
  tx: Transaction,
  ride: { id: string; organizationId: string; passengers: number },
  fee: { amount: string; currency: Currency },
): Promise<void> {
  if (toScaled(fee.amount, 2) === 0n) return;
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: ride.organizationId,
      taxiRideId: ride.id,
      kind: 'ride_driver_penalty',
      collectedBy: 'operator',
      payee: 'driver',
      seats: 0,
      currency: fee.currency,
      gross: fee.amount,
      commissionRate: '100.00',
      commission: fee.amount,
      earned: fromScaled(-toScaled(fee.amount, 2), 2),
    })
    .onConflictDoNothing({
      target: [
        settlementEntries.taxiRideId,
        settlementEntries.kind,
        settlementEntries.organizationId,
      ],
    });
}

/**
 * The commission this independent driver pays (ADR-308): the platform's rate minus the discount of
 * the level they stand on. Without a level, or when the discount is zero, the rate as it is.
 */
export async function commissionForDriver(
  db: Database | Transaction,
  userId: string | null,
  at = new Date(),
): Promise<string> {
  const rate = await independentCommissionAt(db, at);
  if (!userId || Number(rate) <= 0) return rate;
  const [row] = await db
    .select({ discount: driverLevels.commissionDiscount })
    .from(driverLevelStatus)
    .innerJoin(driverLevels, eq(driverLevels.id, driverLevelStatus.levelId))
    .where(eq(driverLevelStatus.userId, userId));
  return row ? discountedRate(rate, row.discount) : rate;
}

/** The commission in force and an announced change still to come (ADR-045). */
export async function independentCommission(
  db: Database | Transaction,
  now = new Date(),
): Promise<IndependentCommission> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1));
  if (!row) throw new Error('platform_settings has no row: run the migrations');
  const upcoming =
    row.independentCommissionNextRate !== null &&
    row.independentCommissionNextFrom !== null &&
    row.independentCommissionNextFrom > now;
  return {
    rate: await independentCommissionAt(db, now),
    next: upcoming
      ? {
          rate: row.independentCommissionNextRate!,
          from: row.independentCommissionNextFrom!.toISOString(),
        }
      : null,
  };
}

/**
 * What a confirmed tourism booking earns the operator that sells the offer (ADR-261): the total
 * less the commission in force. The platform collected the money, so it owes the operator
 * `earned`. Platform-owned offers earn nothing. Once per booking.
 */
export async function recordTourismEarning(tx: Transaction, bookingId: string): Promise<void> {
  const [row] = await tx
    .select({
      organizationId: tourismItems.organizationId,
      total: tourismBookings.total,
      seats: tourismBookings.seats,
    })
    .from(tourismBookings)
    .innerJoin(tourismDepartures, eq(tourismDepartures.id, tourismBookings.departureId))
    .innerJoin(tourismItems, eq(tourismItems.id, tourismDepartures.itemId))
    .where(eq(tourismBookings.id, bookingId));
  if (!row?.organizationId) return;
  const rate = normalizeRate((await policyFor(tx, row.organizationId)).commissionRate);
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: row.organizationId,
      tourismBookingId: bookingId,
      collectedBy: 'platform',
      payee: 'organization',
      seats: row.seats,
      currency: 'USD',
      gross: row.total,
      commissionRate: rate,
      ...splitFare(row.total, rate),
    })
    .onConflictDoNothing({
      target: [settlementEntries.tourismBookingId, settlementEntries.kind],
    });
}

/**
 * Takes a refunded tourism booking's money out of the operator's ledger (ADR-264): negative
 * amounts, once per booking. Like a bus cancellation, the refund comes out of what the operator
 * earned and the platform keeps its commission, except the part beyond that. Platform-owned
 * offers have no entry and nothing happens.
 */
export async function recordTourismRefund(
  tx: Transaction,
  bookingId: string,
  fareRefund: string,
  /** Seats given back; omitted: all of them. */
  seats?: number,
): Promise<void> {
  const [earning] = await tx
    .select()
    .from(settlementEntries)
    .where(
      and(eq(settlementEntries.tourismBookingId, bookingId), eq(settlementEntries.kind, 'booking')),
    );
  if (!earning) return;
  const { fromEarned, fromCommission } = splitRefund(fareRefund, earning.earned);
  const negative = (amount: string) => (toScaled(amount, 2) === 0n ? '0.00' : `-${amount}`);
  await tx
    .insert(settlementEntries)
    .values({
      organizationId: earning.organizationId,
      tourismBookingId: bookingId,
      kind: 'cancellation',
      collectedBy: earning.collectedBy,
      paymentMethod: earning.paymentMethod,
      vesPerUsd: earning.vesPerUsd,
      payee: earning.payee,
      seats: -(seats ?? earning.seats),
      currency: earning.currency,
      gross: negative(fareRefund),
      commissionRate: earning.commissionRate,
      commission: negative(fromCommission),
      earned: negative(fromEarned),
    })
    .onConflictDoNothing({
      target: [settlementEntries.tourismBookingId, settlementEntries.kind],
    });
}
