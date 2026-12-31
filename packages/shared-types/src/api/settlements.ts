import type { Currency } from './network.js';
import type { OrganizationType } from './organizations.js';
import type { PaymentAccount, PaymentCurrency, PaymentMethod } from './payments.js';
import type { SaleMethod } from './reports.js';

/**
 * Settlements (ADR-018, step 4). Every paid booking earns its operator the fare minus the
 * platform commission, in the fare's currency. Platform staff record the payouts they make; the
 * balance is what the platform still owes, per currency.
 */

/** Commission as a percentage with up to two decimals, e.g. `"8.50"`. */
export const COMMISSION_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

/**
 * Refund when a passenger cancels a paid booking: `percent` of the fare back when they cancel at
 * least `hoursBefore` hours before boarding. Tiers go from the earliest to the latest; after the
 * last one nothing is refunded. The platform keeps its commission (ADR-025).
 */
export interface RefundTier {
  /** Whole hours or quarters of an hour (0.5 = 30 minutes). */
  hoursBefore: number;
  percent: number;
}

export const MAX_REFUND_TIERS = 4;

/**
 * 100 % up to 24 h before, 75 % up to 6 h, 50 % up to 2 h, and 25 % in the final window
 * before departure (ADR-329 policy review). Once the departure has left, and for no-shows, nothing
 * is refunded. The small final-window refund softens the passenger impact without making a
 * post-departure cancellation possible.
 */
export const DEFAULT_REFUND_TIERS: readonly RefundTier[] = [
  { hoursBefore: 24, percent: 100 },
  { hoursBefore: 6, percent: 75 },
  { hoursBefore: 2, percent: 50 },
  { hoursBefore: 0, percent: 25 },
];

/**
 * Suburban routes (decided by the product owner): 100 % up to 24 h before, 75 % up to 2 h, 50 % up
 * to 30 minutes, and nothing in the last 30 minutes.
 */
export const DEFAULT_SUBURBAN_REFUND_TIERS: readonly RefundTier[] = [
  { hoursBefore: 24, percent: 100 },
  { hoursBefore: 2, percent: 75 },
  { hoursBefore: 0.5, percent: 50 },
];

/** "48 h", "2 h", "30 min", "1 h 30 min" */
export function formatHoursBefore(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Why a list of tiers is invalid, or null: 1–4 tiers, hours in quarters of an hour (0–720)
 * strictly decreasing.
 */
export function refundTiersProblem(tiers: readonly RefundTier[]): string | null {
  if (tiers.length < 1 || tiers.length > MAX_REFUND_TIERS) return 'Use between 1 and 4 tiers';
  for (const [i, tier] of tiers.entries()) {
    if (!Number.isInteger(tier.hoursBefore * 4) || tier.hoursBefore < 0 || tier.hoursBefore > 720)
      return 'hoursBefore must be between 0 and 720 hours, in quarters of an hour (0.5 = 30 min)';
    if (!Number.isInteger(tier.percent) || tier.percent < 0 || tier.percent > 100)
      return 'percent must be a whole number between 0 and 100';
    if (i > 0 && tier.hoursBefore >= tiers[i - 1]!.hoursBefore)
      return 'Tiers must go from the most hours before departure to the fewest';
  }
  return null;
}

/** Percent of the fare refunded when cancelling `hoursLeft` hours before boarding. */
export function refundPercentFor(tiers: readonly RefundTier[], hoursLeft: number): number {
  if (hoursLeft <= 0) return 0;
  return tiers.find((tier) => hoursLeft >= tier.hoursBefore)?.percent ?? 0;
}

/**
 * Who receives passengers' payments for an operator (ADR-027). `platform` (default): the
 * platform's accounts; it pays the operator what it earned. `operator`: the operator's own
 * accounts; it verifies its payments, sends its refunds and owes the platform its commission.
 */
export const PAYMENT_COLLECTIONS = ['platform', 'operator'] as const;
export type PaymentCollection = (typeof PAYMENT_COLLECTIONS)[number];

/** A request to collect passengers' payments in the organization's own accounts (ADR-192). */
export const COLLECTION_REQUEST_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'cancelled',
] as const;
export type CollectionRequestStatus = (typeof COLLECTION_REQUEST_STATUSES)[number];

export const COLLECTION_REQUEST_NOTE_MIN = 10;
export const COLLECTION_REQUEST_NOTE_MAX = 500;

export interface CollectionRequest {
  id: string;
  status: CollectionRequestStatus;
  /** Why the organization asks, in its own words. */
  note: string;
  /** The administrator's answer; always present when rejected. */
  decisionNote: string | null;
  requestedBy: string;
  createdAt: string;
  decidedAt: string | null;
}

/** What the organization sees: the current state and its recent requests. */
export interface OrganizationCollectionRequests {
  /** Who receives the passengers' payments today. */
  paymentCollection: PaymentCollection;
  /** Accounts the organization has active: a request needs at least one. */
  activeAccounts: number;
  requests: CollectionRequest[];
}

/** `POST /organizations/:id/collection-requests` */
export interface CreateCollectionRequestRequest {
  note: string;
}

/** `GET /admin/collection-requests`: the pending ones, oldest first. */
export interface AdminCollectionRequest extends CollectionRequest {
  organization: { id: string; name: string };
  activeAccounts: number;
}

/** `POST /admin/collection-requests/:id/reject` (the note is required) and `/approve`. */
export interface DecideCollectionRequestRequest {
  note?: string;
}

/** Commission and refund tiers in force (the platform's, or an operator's own). */
export interface SettlementPolicy {
  /** Percentage, e.g. `"8.00"`. */
  commissionRate: string;
  /** Intercity routes; an operator can have its own (`SetOrganizationPolicyRequest`). */
  refundTiers: RefundTier[];
  /** Suburban routes, for every operator (ADR-028). */
  suburbanRefundTiers: RefundTier[];
  /** Cancelling a taxi or motorcycle ride a line already took (stretch rides). */
  rideCancellation: RideCancellationPolicy;
}

/**
 * Cancelling a stretch ride after a line took it (decided by the product owner): free for
 * `freeMinutes` after it was taken (and up to 30 minutes before a ride booked for later); later,
 * the passenger owes the line a fee, paid in cash on the next taxi or motorcycle ride: half of
 * `feePercent` of its fare during the first `RIDE_EARLY_FEE_MINUTES`, then `feePercent` (ADR-329). Trips paid with a pack go back to it either way.
 */
export interface RideCancellationPolicy {
  freeMinutes: number;
  feePercent: number;
}

export const DEFAULT_RIDE_CANCELLATION: RideCancellationPolicy = { freeMinutes: 5, feePercent: 50 };

/**
 * The fee starts at half of `feePercent` (25 % by default) while the driver has just set out, and
 * reaches the whole of it this many minutes after the free ones end (ADR-329): the driver loses
 * more the longer they have been on their way.
 */
export const RIDE_EARLY_FEE_MINUTES = 10;

/** The fee percentage owed when cancelling during the first `RIDE_EARLY_FEE_MINUTES`. */
export const earlyRideFeePercent = (feePercent: number): number => Math.round(feePercent / 2);

/**
 * The driver's side of the same balance (ADR-083). A driver who gives back a ride after the free
 * minutes of the passenger's policy owes `DRIVER_RELEASE_FEE_PERCENT` of the stretch fare (on the
 * platform's own line, as commission debt); every late release counts, on any line, and
 * `DRIVER_RELEASE_STRIKES.count` of them within `hours` keep the driver from taking rides until the
 * oldest one is `hours` old.
 */
export const DRIVER_RELEASE_FEE_PERCENT = 25;
export const DRIVER_RELEASE_STRIKES = { count: 3, hours: 24 };
/** A driver who waited this long at the pickup may report the passenger did not show up. */
export const TAXI_NO_SHOW_WAIT_MINUTES = 10;

export const PAYOUT_METHODS = ['bank_transfer', 'pago_movil', 'usdt'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  bank_transfer: 'Transferencia bancaria',
  pago_movil: 'Pago móvil',
  usdt: 'USDT',
};

/** What the platform owes an operator in one currency. Amounts are decimals with two places. */
export interface SettlementBalance {
  currency: Currency;
  /** Fares of paid bookings. */
  gross: string;
  commission: string;
  /** `gross - commission`. */
  earned: string;
  /** Fares the operator received directly in its own accounts (minus what it refunded). */
  collected: string;
  /** Payouts made (voided ones excluded). */
  paidOut: string;
  /** What the operator paid the platform (its commission on what it collected). */
  received: string;
  /**
   * Fares of routes paid to their drivers (ADR-030): not part of `earned` or `balance`; see
   * `OrganizationSettlement.drivers`.
   */
  forDrivers: string;
  /**
   * `earned - collected - paidOut + received`: still owed to the operator, or, when negative,
   * what the operator owes the platform.
   */
  balance: string;
}

export interface OrganizationSettlement {
  organizationId: string;
  /** Commission applied to new bookings: the override, or the platform default. */
  commissionRate: string;
  /** Set by platform staff for this operator; null when the default applies. */
  commissionOverride: string | null;
  /** Refund tiers applied to this operator's cancellations, and its own ones if any. */
  refundTiers: RefundTier[];
  refundTiersOverride: RefundTier[] | null;
  /** The platform's tiers for suburban routes (operators have no override). */
  suburbanRefundTiers: RefundTier[];
  rideCancellation: RideCancellationPolicy;
  /** Its departures accept trip packs; the platform pays it its fare for each trip used. */
  acceptsTripPacks: boolean;
  /** Who receives this operator's passengers' payments. */
  paymentCollection: PaymentCollection;
  /** One per currency with activity, USD first. */
  balances: SettlementBalance[];
  /** What drivers of this organization earned on routes paid to drivers (ADR-030). */
  drivers: DriverBalance[];
}

/**
 * A driver's earnings with one organization in one currency. `driver` is null for sales whose
 * trip has no driver assigned yet: they are paid once dispatch assigns one.
 */
export interface DriverBalance {
  driver: { id: string; name: string } | null;
  currency: Currency;
  /** Fares credited minus commissions (ADR-045); negative when commissions on cash rides exceed them. */
  earned: string;
  /** Paid to the driver, including automatic payouts still `pending`. */
  paidOut: string;
  /** What the driver paid the platform for commissions they owed. */
  collected: string;
  /** Automatic payouts created but not sent yet (part of `paidOut`). */
  pending: string;
  /** `earned − paidOut + collected`; negative is what the driver owes the platform. */
  balance: string;
  /** Where the driver wants to be paid; null if the driver has not set it. */
  payoutAccount: DriverPayoutAccount | null;
}

/** `PUT /me/payout-account`: where a driver is paid (ADR-030). */
export interface DriverPayoutAccount {
  method: PayoutMethod;
  /** Bank (pago móvil, transfer) or network (USDT). */
  bank: string;
  /** Phone (pago móvil), account number (transfer) or wallet address (USDT). */
  account: string;
  /** Holder's ID document, e.g. V-12345678. */
  holderId: string;
  holderName: string;
}

/** `GET /me/earnings`: a driver's balances with each organization. */
export interface DriverEarnings {
  balances: (Omit<DriverBalance, 'driver' | 'payoutAccount'> & {
    organization: { id: string; name: string };
  })[];
  payoutAccount: DriverPayoutAccount | null;
  /** For independent drivers: the commission on their rides, and a change already announced. */
  commission: IndependentCommission | null;
}

/** What a line of the driver's history is (ADR-395). */
export const DRIVER_MOVEMENT_KINDS = [
  'trip',
  'ride',
  'cancellation',
  'ride_fee',
  'commission',
  'penalty',
  'payout',
  'debt_payment',
] as const;
export type DriverMovementKind = (typeof DRIVER_MOVEMENT_KINDS)[number];

/**
 * `GET /me/earnings/history?before=&limit=`: one line of what moved the driver's balance, newest
 * first. `amount` is signed as it affects what the platform owes the driver: a sale is positive, a
 * commission on a cash ride or a cancellation negative; a `payout` (money sent to the driver) and a
 * `debt_payment` (commissions the driver paid) are shown as the amount that moved, always positive.
 */
export interface DriverMovement {
  id: string;
  kind: DriverMovementKind;
  at: string;
  currency: Currency;
  amount: string;
  organization: { id: string; name: string };
  /** Booking code, or the transfer reference; null for rides. */
  reference: string | null;
  /** Only for payouts: `pending` until the transfer is made. */
  status: 'pending' | 'sent' | null;
}

/**
 * Commission and payouts of independent drivers (ADR-045). The platform's lines charge
 * `rate` percent of each completed ride's fare; a higher rate applies `INDEPENDENT_COMMISSION_NOTICE_DAYS`
 * after it is announced (Conditions for Independent Drivers, 4.2), a lower one at once.
 */
export const INDEPENDENT_COMMISSION_NOTICE_DAYS = 30;

/** Positive balances of at least this much are paid automatically every week. */
/** Hours the first payout to a new or changed payout account waits (ADR-207). */
export const PAYOUT_ACCOUNT_HOLD_HOURS = 48;

export const DRIVER_PAYOUT_MINIMUM: Record<Currency, string> = { USD: '5.00', VES: '200.00' };

/** Owing more than this in commissions keeps an independent driver offline until they pay it. */
export const DRIVER_DEBT_LIMIT: Record<Currency, string> = { USD: '20.00', VES: '800.00' };

/** `GET /admin/independent-commission` (also in `DriverEarnings`). */
export interface IndependentCommission {
  /** Percentage in force, e.g. `"10.00"`. */
  rate: string;
  /** An announced change and when it starts. */
  next: { rate: string; from: string } | null;
}

/** `PUT /admin/independent-commission` */
export interface SetIndependentCommissionRequest {
  rate: string;
  reason?: string;
}

/** `POST /admin/payouts/:id/sent`: an automatic payout was transferred. */
export interface MarkPayoutSentRequest {
  reference: string;
}

/** `GET /admin/driver-payouts/pending`: an automatic payout waiting to be transferred. */
export interface PendingDriverPayout extends Payout {
  line: string;
  /** Where to send it, as the driver registered it. */
  account: DriverPayoutAccount | null;
}

/**
 * Paying a commission debt (ADR-046): the independent driver transfers to one of the platform's
 * accounts, in the debt's currency, and reports it; finance confirms it (it is then recorded as
 * a collection) or rejects it.
 */
export const DEBT_PAYMENT_METHODS: Record<Currency, readonly PaymentMethod[]> = {
  VES: ['pago_movil', 'bank_transfer'],
  USD: ['usdt'],
};

export type DriverDebtReportStatus = 'reported' | 'confirmed' | 'rejected';

export interface DriverDebtReport {
  id: string;
  organizationId: string;
  currency: Currency;
  amount: string;
  method: PaymentMethod;
  /** The transfer's operation number. */
  reference: string;
  status: DriverDebtReportStatus;
  rejectionReason: string | null;
  /** The driver attached the transfer's proof (ADR-160). */
  hasReceipt: boolean;
  createdAt: string;
  reviewedAt: string | null;
}

/** `GET /me/debts`: what the driver owes each line of the platform, and where to pay it. */
export interface DriverDebt {
  organization: { id: string; name: string };
  currency: Currency;
  /** Positive: what they owe. */
  amount: string;
  /** The platform's active accounts for this currency. */
  accounts: Pick<PaymentAccount, 'method' | 'fields'>[];
  /** The last report: waiting for review, or rejected with its reason. */
  report: DriverDebtReport | null;
}

/**
 * `GET /me/debt-receipts` (ADR-143): a commission payment finance confirmed, as the proof the
 * driver keeps. `code` is the receipt number; `confirmedAt` is when finance verified it.
 */
export interface DriverDebtReceipt {
  id: string;
  code: string;
  line: string;
  currency: Currency;
  amount: string;
  method: PaymentMethod;
  /** The transfer's operation number. */
  reference: string;
  /** When the driver reported it, and when finance confirmed it (UTC ISO). */
  reportedAt: string;
  confirmedAt: string;
}

/** `POST /me/debt-payments` */
export interface ReportDebtPaymentRequest {
  organizationId: string;
  currency: Currency;
  amount: string;
  method: PaymentMethod;
  reference: string;
}

/** `GET /admin/driver-debt-reports`: reports waiting for finance. */
export interface DriverDebtReportForReview extends DriverDebtReport {
  driver: { id: string; name: string; phone: string | null };
  line: string;
  /** What they owe now. */
  owed: string;
}

/** `POST /admin/driver-debt-reports/:id/reject` */
export interface RejectDebtReportRequest {
  reason: string;
}

/** `POST /admin/driver-payouts/run`: what a weekly run created. */
export interface DriverPayoutRun {
  week: string;
  created: number;
  /** Paid at once by the simulated provider (`PAYOUT_PROVIDER=simulated`). */
  sent: number;
}

/**
 * One paid booking in an operator's ledger; its amounts are frozen at confirmation. A taxi or
 * motorcycle ride paid with a trip pack is an entry too (`taxiRideId`; `bookingCode` is then
 * `TAXI-…` and `route.name` describes the stretch).
 */
export interface SettlementEntry {
  id: string;
  /** Exactly one of the two is set. */
  bookingId: string | null;
  taxiRideId: string | null;
  /**
   * `cancellation` entries are negative: the refund taken back when a passenger cancelled.
   * `ride_cancellation_fee`: a late-cancelled ride's fee, earned by the line that went out, or
   * collected in cash by the line of the passenger's next ride (it owes it to the platform).
   * `ride_commission`: the platform's commission on an independent driver's cash ride (ADR-045),
   * a negative `earned` the driver owes. `ride_driver_penalty`: what the driver owes the platform for
   * giving back a ride late (ADR-083), also a negative `earned`.
   */
  kind:
    | 'booking'
    | 'cancellation'
    | 'ride_cancellation_fee'
    | 'ride_commission'
    | 'ride_driver_penalty';
  /** Who received the passenger's money. */
  collectedBy: PaymentCollection;
  bookingCode: string;
  route: { id: string; name: string };
  serviceDate: string;
  seats: number;
  currency: Currency;
  gross: string;
  commissionRate: string;
  commission: string;
  earned: string;
  /** How it was paid, and the BCV bolívares per dollar frozen with it (ADR-194); null: unknown. */
  paymentMethod: SaleMethod | null;
  vesPerUsd: string | null;
  createdAt: string;
}

/** `to_operator`: the platform paid the operator. `from_operator`: the operator paid its commission. */
export const PAYOUT_DIRECTIONS = ['to_operator', 'from_operator'] as const;
export type PayoutDirection = (typeof PAYOUT_DIRECTIONS)[number];

export interface Payout {
  id: string;
  organizationId: string;
  /** Set when the payout went to one of the organization's drivers. */
  driver: { id: string; name: string } | null;
  direction: PayoutDirection;
  currency: Currency;
  amount: string;
  method: PayoutMethod;
  /** Bank or wallet reference of the transfer; empty while `pending`. */
  reference: string;
  note: string | null;
  /**
   * `pending`: an automatic payout to a driver waiting to be transferred (ADR-045); it already
   * counts against the balance. `sent`: transferred.
   */
  status: 'pending' | 'sent';
  /** True for the weekly automatic payouts. */
  automatic: boolean;
  /**
   * Part of `amount` the platform keeps to repay an advance (ADR-311): the balance is paid out in
   * full, but the transfer is `amount - advanceDeduction`.
   */
  advanceDeduction: string;
  createdAt: string;
  /** Voided payouts do not count against the balance. */
  voidedAt: string | null;
  voidReason: string | null;
  /**
   * Second approval (ADR-211). `needed` is 0 when the amount was under the threshold; otherwise
   * another finance person must approve before the payout counts as confirmed (it already
   * counts against the balance).
   */
  approval: { needed: number; approvedBy: number };
  /** A request to void it, waiting for another finance person to approve. */
  voidRequest: {
    requestedAt: string;
    reason: string;
    needed: number;
    approvedBy: number;
  } | null;
}

/** `GET/PUT /admin/payout-approval` (ADR-211). */
export interface PayoutApprovalSettings {
  /** Payouts of at least this amount need approval, per currency. */
  thresholdUsd: string;
  thresholdVes: string;
  /** People besides the one who recorded it (1 to 3, so at least two people in all). */
  approvalsRequired: number;
  /** Finance people able to approve today; with fewer than 2 the same person may approve. */
  financePeople: number;
}

export const PAYOUT_APPROVAL_MAX_APPROVERS = 3;

/** `GET /organizations/:id/settlement/entries?month=YYYY-MM` (Venezuelan calendar month). */
export interface SettlementEntriesQuery {
  month?: string;
  /** Page size (1-100, 100 by default) and how many entries to skip, newest first. */
  limit?: number;
  offset?: number;
}

/** Largest page of month entries the API returns. */
export const SETTLEMENT_ENTRIES_MAX_PAGE = 100;

/**
 * `GET /organizations/:id/settlement/entries/summary?month=YYYY-MM`: what the whole month adds up
 * to, one row per currency (USD first), however many entries the list pages through. Cancellations
 * are negative entries, so they already reduce the totals and are not counted as sales.
 */
export interface SettlementMonthSummary {
  currency: Currency;
  /** Paid bookings (cancellations and fees are not sales). */
  sales: number;
  gross: string;
  commission: string;
  earned: string;
}

/** What the line's units of one partner (socio) earned in a month, per currency (ADR-209). */
export interface PartnerEarnings {
  /** Null: entries of units without a partner, rides and entries without a vehicle. */
  partnerName: string | null;
  plates: string[];
  currency: Currency;
  entries: number;
  seats: number;
  gross: string;
  commission: string;
  earned: string;
}

// --- Platform staff ----------------------------------------------------------------------------

/** One row of `GET /admin/settlements`: every operator with activity or a commission override. */
export interface AdminSettlementSummary extends OrganizationSettlement {
  organization: { id: string; name: string; type: OrganizationType };
}

/** `PUT /admin/settlement-policy` — the platform defaults. Omitting the suburban tiers keeps them. */
export type UpdateSettlementPolicyRequest = Omit<
  SettlementPolicy,
  'suburbanRefundTiers' | 'rideCancellation'
> & {
  reason?: string;
  suburbanRefundTiers?: RefundTier[];
  rideCancellation?: RideCancellationPolicy;
};

/** The tiers that apply to a booking of a route of `scope` (suburban: the same for everyone). */
export function refundTiersForScope(
  policy: Pick<SettlementPolicy, 'refundTiers' | 'suburbanRefundTiers'>,
  scope: 'interurban' | 'suburban',
): RefundTier[] {
  return scope === 'suburban' ? policy.suburbanRefundTiers : policy.refundTiers;
}

/** Why a setting changed; optional, shown in the settings history (ADR-066). */
export const MAX_SETTING_REASON_LENGTH = 300;

/** The settings whose changes are kept in the history (ADR-066). */
export const SETTING_KEYS = [
  'commission_rate',
  'refund_tiers',
  'suburban_refund_tiers',
  'ride_cancellation',
  'independent_commission',
  'payment_collection',
  'accepts_trip_packs',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** One line of `GET /admin/settings-history`: a setting went from `from` to `to`. */
export interface SettingChange {
  id: string;
  /** `platform`: the defaults for everyone; `organization`: one operator's own agreement. */
  scope: 'platform' | 'organization';
  organization: { id: string; name: string } | null;
  key: SettingKey;
  /** Null when the setting did not exist before (first value, or an operator's first override). */
  from: unknown;
  /** Null when an operator's override was removed (back to the platform default). */
  to: unknown;
  reason: string | null;
  /** When it starts to apply (a raise announced for later is in the future). */
  effectiveFrom: string;
  changedBy: { id: string; name: string } | null;
  createdAt: string;
}

/** Settings that can be scheduled to start later (ADR-068). */
export const SCHEDULABLE_SETTING_KEYS = [
  'commission_rate',
  'refund_tiers',
  'suburban_refund_tiers',
] as const;
export type SchedulableSettingKey = (typeof SCHEDULABLE_SETTING_KEYS)[number];

/** A scheduled change must start at least this many minutes from now, and within a year. */
export const MIN_SCHEDULE_MINUTES = 5;
export const MAX_SCHEDULE_DAYS = 366;

/**
 * `POST /admin/scheduled-settings`: `value` is a rate string (`"9.00"`) for `commission_rate` or a
 * list of tiers; with `organizationId`, `null` goes back to the platform's value. Suburban tiers
 * are the platform's only.
 */
export interface ScheduleSettingRequest {
  organizationId?: string;
  key: SchedulableSettingKey;
  value: string | RefundTier[] | null;
  effectiveFrom: string;
  reason?: string;
}

/** A change waiting for its date (`GET /admin/scheduled-settings`). */
export interface ScheduledSetting {
  id: string;
  organization: { id: string; name: string } | null;
  key: SchedulableSettingKey;
  /** The value that will apply; null: the operator goes back to the platform's value. */
  value: unknown;
  /** What applies now, for comparison. */
  current: unknown;
  reason: string | null;
  effectiveFrom: string;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
}

/** `PUT /admin/organizations/:id/policy` — null fields go back to the platform default. */
export interface SetOrganizationPolicyRequest {
  reason?: string;
  commissionRate: string | null;
  refundTiers: RefundTier[] | null;
  /** Omitted: unchanged. */
  paymentCollection?: PaymentCollection;
  /** Its departures accept trip packs (ADR-028). Omitted: unchanged. */
  acceptsTripPacks?: boolean;
}

/**
 * `POST /admin/organizations/:id/payouts` — money sent to the operator (never more than it is
 * owed), or with `direction: from_operator` received from it (never more than it owes).
 */
export interface CreatePayoutRequest {
  direction?: PayoutDirection;
  /** Pay one of the organization's drivers instead of the organization (ADR-030). */
  driverUserId?: string;
  currency: Currency;
  amount: string;
  method: PayoutMethod;
  reference: string;
  note?: string;
}

/** `POST /admin/payouts/:id/void` */
export interface VoidPayoutRequest {
  reason: string;
}

/** A payment whose money must go back to the payer (`GET /admin/refunds`). */
export interface RefundDuePayment {
  paymentId: string;
  /** Exactly one of the three is set. */
  bookingId: string | null;
  tripPackId: string | null;
  tourismBookingId: string | null;
  /** The booking's, trip pack's or tourism booking's code. */
  bookingCode: string;
  /** Null for trip packs and the platform's own tourism: the platform sold them. */
  organization: { id: string; name: string } | null;
  payer: { name: string | null; email: string | null; phone: string | null };
  method: PaymentMethod;
  currency: PaymentCurrency;
  /** What was asked and what actually arrived. */
  amount: string;
  receivedAmount: string | null;
  /** What goes back: part of `amount` after a cancellation, else everything that arrived. */
  refundAmount: string;
  /** True when the passenger cancelled a paid booking (refund per the policy). */
  cancellation: boolean;
  /** True when only the excess of a confirmed payment goes back (the booking stays paid). */
  excess: boolean;
  reference: string;
  providerReference: string | null;
  createdAt: string;
}

// --- Passengers ----------------------------------------------------------------------------------

/**
 * `GET /me/bookings/:id/cancellation` — what cancelling a paid booking now would give back.
 * `cancellable` is false once the passenger boarded or the bus left.
 */
export interface CancellationQuote {
  cancellable: boolean;
  /** Hours from now until the passenger boards (negative once departed). */
  hoursBeforeDeparture: number;
  refundPercent: number;
  /** In the currency the passenger paid with; null when nothing is refunded. */
  refund: { amount: string; currency: PaymentCurrency } | null;
  policy: RefundTier[];
  /**
   * Bookings paid with a trip pack: how many trips go back to the pack if cancelled now (all of
   * them up to 30 minutes before boarding while the pack has not expired, ADR-028); no money is
   * refunded.
   */
  tripPack: { code: string; tripsBack: number } | null;
}

/** `POST /admin/refunds/:paymentId` — the reference of the transfer that sent the money back. */
export interface MarkRefundedRequest {
  reference: string;
}

/** What the daily reconciliation compares (ADR-213). */
export const RECONCILIATION_CHECKS = [
  'payment_without_earning',
  'earning_without_payment',
  'approval_stuck',
] as const;
export type ReconciliationCheck = (typeof RECONCILIATION_CHECKS)[number];

export const RECONCILIATION_CHECK_LABELS: Record<ReconciliationCheck, string> = {
  payment_without_earning: 'Pagos confirmados que no generaron ganancia para la empresa',
  earning_without_payment: 'Ganancias registradas sin un pago confirmado',
  approval_stuck: 'Pagos o anulaciones esperando una segunda aprobación hace más de 2 días',
};

/** Days a payout or void request may wait for its second approval before it is flagged. */
export const RECONCILIATION_APPROVAL_DAYS = 2;

/**
 * How far back the payment checks look. Older payments were reviewed in their time; reading the
 * whole history on every look would make the check slower as the platform grows.
 */
export const RECONCILIATION_WINDOW_DAYS = 30;

export interface ReconciliationFinding {
  check: ReconciliationCheck;
  /** How many records differ. */
  count: number;
  /** Up to 10 identifiers (booking or payout ids) to look up. */
  examples: string[];
}

/** `GET /admin/reconciliation` (ADR-213): empty `findings` means everything adds up. */
export interface ReconciliationReport {
  checkedAt: string;
  findings: ReconciliationFinding[];
}
