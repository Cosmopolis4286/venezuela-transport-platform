import type { Currency } from './network.js';
import type { CashAmount, TripClosureStatus } from './trip-closures.js';

/**
 * How a vehicle's net is shared between its owner and its driver (ADR-327): a percentage of the
 * day's net for the owner, or a fixed daily quota the driver pays the owner ("cuota").
 */
export const SPLIT_MODES = ['percent', 'quota'] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

/** `GET|PUT /organizations/:id/vehicles/:vehicleId/split-rule` (`finance.view` / `finance.manage`). */
export interface SplitRule {
  mode: SplitMode;
  /** `percent`: the owner's share of a positive net, 0 to 100 with up to two decimals. */
  ownerPercent: string | null;
  /** `quota`: what the driver pays the owner each day the vehicle ran. */
  quotaAmount: string | null;
  quotaCurrency: Currency | null;
}

/** The body of `PUT .../split-rule`: only the fields of the chosen mode. */
export type SetSplitRuleRequest = SplitRule;

/** What the company handed a driver ahead of the day's share ("vale", ADR-328). */
export interface VehicleAdvance {
  id: string;
  vehicleId: string;
  amount: string;
  currency: Currency;
  /** Venezuelan calendar day it was given. */
  givenOn: string;
  /** Who received it (free text: the driver of the day may not have an account). */
  driverName: string | null;
  /** The driver's account when the vale is tied to one (ADR-341): they see it in their app. */
  driverUserId: string | null;
  note: string | null;
  createdAt: string;
}

/** `POST /organizations/:id/vehicles/:vehicleId/driver-advances` (`finance.manage`). */
export interface CreateVehicleAdvanceRequest {
  amount: string;
  currency: Currency;
  givenOn: string;
  driverName?: string;
  /** A driver who drove for the company lately: ties the vale to their account (ADR-341). */
  driverUserId?: string;
  note?: string;
}

/** A driver who drove for the company lately, to pick who got a vale (ADR-341). */
export interface RecentDriver {
  userId: string;
  name: string;
}

/** The newest advances of one vehicle that the list returns. */
export const VEHICLE_ADVANCES_LIMIT = 100;
/** How far back "drove for the company lately" looks (ADR-341). */
export const RECENT_DRIVER_DAYS = 62;
export const MAX_VEHICLE_ADVANCE_TEXT_LENGTH = 120;

/** The net of a day shared by the vehicle's rule. */
export interface DayCloseSplit {
  rule: SplitRule;
  owner: CashAmount[];
  driver: CashAmount[];
  /** The driver's share minus the advances given that day: negative, the driver owes the difference. */
  driverBalance: CashAmount[];
  /** What the driver owed (negative) or was owed from the earlier days not yet settled (ADR-331). */
  carried: CashAmount[];
  /** `carried` plus `driverBalance`: where the account stands at the end of this day. */
  accumulated: CashAmount[];
  /** The last day the owner and driver squared up; days before it are not carried. */
  settledThrough: string | null;
  /** The settlement that marks `settledThrough`, to undo it. */
  settlementId: string | null;
}

/** Days before the one asked that the carried balance looks back at most (ADR-331). */
export const CARRY_DAYS_LIMIT = 31;

/** `POST /organizations/:id/vehicles/:vehicleId/balance-settlements` (`finance.manage`). */
export interface CreateBalanceSettlementRequest {
  /** Every day up to and including this one counts as squared up. */
  throughDay: string;
  note?: string;
}

/** Owner and driver squared up the account of a vehicle through a day (ADR-331). */
export interface BalanceSettlement {
  id: string;
  vehicleId: string;
  throughDay: string;
  note: string | null;
  createdAt: string;
}

/**
 * The day's close, vehicle by vehicle (ADR-318): everything one car earned and spent on a day in
 * one place, so the owner does not add up trip closures, expenses and parcels by hand. Amounts
 * are per currency and never converted.
 */
export interface DayCloseTrip {
  tripId: string;
  departsAt: string;
  route: string;
  driver: string | null;
  /** The vehicle reached its destination, so the driver can close the cash. */
  arrived: boolean;
  /** The driver's cash closing (ADR-186); null while not closed. */
  closure: {
    status: TripClosureStatus;
    declared: CashAmount[];
    /** How many things the system could not match (short or over cash, unboarded cash bookings). */
    discrepancies: number;
  } | null;
}

export interface DayCloseUnit {
  /** Null: trips of the day with no vehicle assigned. */
  vehicleId: string | null;
  plate: string | null;
  label: string | null;
  trips: DayCloseTrip[];
  closedTrips: number;
  /** Tickets sold in the app: the company's ledger lines, net of commission and refunds. */
  appSales: CashAmount[];
  /** Cash the system expects: collected on boarding plus the driver's recorded cash sales. */
  cashExpected: CashAmount[];
  /** Cash counted: what the driver declared at closing, or the expected cash of a trip not closed. */
  cashCounted: CashAmount[];
  /** Parcels carried that the company has already collected. */
  parcelsCollected: CashAmount[];
  /** Parcels carried whose charge is still to collect (not counted in the result). */
  parcelsPending: CashAmount[];
  /** Written by the company for the vehicle on this day. */
  companyCosts: CashAmount[];
  /** Shared by the drivers on these trips (ADR-199) and not already covered by a company cost. */
  sharedCosts: CashAmount[];
  /** App sales + cash counted + parcels collected. */
  income: CashAmount[];
  costs: CashAmount[];
  net: CashAmount[];
  /** Closings with discrepancies not yet reviewed. */
  toReview: number;
  /** Given to the driver on this day; not a cost of the vehicle, so the net does not change (ADR-328). */
  advances: CashAmount[];
  /** The net shared between owner and driver by the vehicle's rule; null without one (ADR-327). */
  split: DayCloseSplit | null;
}

/** `GET /organizations/:id/reports/day-close?date=` (`finance.view`). */
export interface DayClose {
  date: string;
  units: DayCloseUnit[];
  /** Cash sales of the day that could not be tied to a trip: in no closing (ADR-190). */
  unassignedCash: CashAmount[];
}

/** `GET /organizations/:id/reports/vehicle-balance/:vehicleId`: the driver account as of today (ADR-333). */
export interface VehicleBalance {
  date: string;
  /** Null when the vehicle has no sharing rule. */
  split: DayCloseSplit | null;
}

/**
 * What a driver sees of the account of a vehicle they drove lately (ADR-340): where it stands
 * after the sharing rule and the advances, not the company's figures.
 */
export interface DriverVehicleAccount {
  vehicleId: string;
  plate: string;
  label: string | null;
  /** The company that runs the vehicle. */
  organizationName: string;
  /** Negative: the driver owes the difference. Empty: square. */
  accumulated: CashAmount[];
  /** What comes from earlier days not yet settled. */
  carried: CashAmount[];
  settledThrough: string | null;
  rule: SplitRule;
  /** The vales given to this driver on this vehicle in the last month (ADR-341). */
  myAdvances: {
    id: string;
    givenOn: string;
    amount: string;
    currency: Currency;
    note: string | null;
  }[];
}

/** `GET /me/vehicle-accounts`: vehicles with a sharing rule that the driver drove in the last month. */
export const DRIVER_ACCOUNT_DAYS = 31;
export const DRIVER_ACCOUNTS_LIMIT = 5;
