import type { ExpenseKind } from './driver-tools.js';
import type { Currency } from './network.js';

/**
 * What a company spends on one of its vehicles (fuel, parts, tolls…), written by whoever handles
 * its money (ADR-290). It is the company's own record, unlike the drivers' private expenses
 * (ADR-076) that a driver may choose to share per departure (ADR-199).
 */
export interface VehicleExpense {
  id: string;
  vehicleId: string;
  kind: ExpenseKind;
  amount: string;
  currency: Currency;
  /** Venezuelan calendar day. */
  spentOn: string;
  note: string | null;
  /** Who wrote it, for the person reading the list. */
  createdByName: string | null;
  createdAt: string;
  /**
   * The cost a driver shared that this one is the same as (ADR-293): only this one is subtracted
   * in the unit's profitability, so the money is counted once.
   */
  covers: SharedExpenseRef | null;
  /** Shared costs that look like this one (same kind, near date and amount) and are not linked. */
  possibleMatches: SharedExpenseRef[];
  /** Why the amount or kind differs from the shared cost it covers (ADR-297); null when equal. */
  coverNote: string | null;
  /** Company amount minus the shared one, signed, when it covers one and the amounts differ. */
  coverDifference: string | null;
  /** The link was made by the system because the two were identical (ADR-297). */
  coverAuto: boolean;
  /** A person said this one is not a duplicate: it is no longer suggested or reminded. */
  duplicateReviewed: boolean;
}

/** A cost a driver shared with the organization on a departure of one of its vehicles (ADR-199). */
export interface SharedExpenseRef {
  id: string;
  kind: ExpenseKind;
  amount: string;
  currency: Currency;
  /** Venezuelan calendar day. */
  spentOn: string;
  driverName: string | null;
  /** "Caracas → Mérida", as the route is named. */
  tripLabel: string | null;
  departsAt: string | null;
}

/** A shared cost is looked for this many days around the company's one (ADR-293). */
export const EXPENSE_MATCH_DAYS = 3;
/** …and its amount may differ by up to this percentage of the larger one. */
export const EXPENSE_MATCH_TOLERANCE_PERCENT = 10;
/** Unlinked shared costs of the vehicle are offered when writing a cost: the last N days. */
export const SHARED_EXPENSE_WINDOW_DAYS = 60;

/** Longest and shortest «why the amount differs» note (ADR-297). */
export const MAX_COVER_NOTE_LENGTH = 200;
export const MIN_COVER_NOTE_LENGTH = 3;

/** `PUT /organizations/:id/vehicles/:vehicleId/expenses/:expenseId/covers` (`finance.manage`). */
export interface LinkVehicleExpenseRequest {
  /** The shared cost this one is the same as; `null` removes the link. */
  driverExpenseId: string | null;
  /** Required when the amount or the kind differs from the shared cost (ADR-297). */
  coverNote?: string;
  /** With `driverExpenseId: null`: this cost is not a duplicate, stop suggesting or reminding. */
  notDuplicate?: boolean;
}

/** `POST /organizations/:id/vehicles/:vehicleId/expenses` (`finance.manage`). */
export interface CreateVehicleExpenseRequest {
  kind: ExpenseKind;
  /** Up to two decimals, greater than zero. */
  amount: string;
  currency: Currency;
  /** Not in the future. */
  spentOn: string;
  note?: string;
  /**
   * The shared cost of a driver this one repeats (ADR-293). Left out, an identical unlinked one
   * is linked by the system (ADR-297).
   */
  coversDriverExpenseId?: string | null;
  /** Required when the amount or the kind differs from the shared cost it covers (ADR-297). */
  coverNote?: string;
  /** This cost repeats none: it is not linked by the system nor suggested as a duplicate. */
  notDuplicate?: boolean;
}

/** Most expenses the list of one vehicle returns, newest first. */
export const VEHICLE_EXPENSES_LIMIT = 100;

export interface UnitProfitability {
  vehicleId: string;
  plate: string;
  label: string | null;
  /** Departures of the range that ran with this vehicle. */
  trips: number;
  /** Ledger lines of the organization's bookings on those departures (net of commission). */
  earned: { currency: Currency; amount: string }[];
  /** Written by the company for this vehicle and dated in the range. */
  companyCosts: { currency: Currency; amount: string }[];
  /** Shared by the drivers on those departures (ADR-199). */
  sharedCosts: { currency: Currency; amount: string }[];
  /** Earned minus both costs, only in currencies with costs that earned in the same one. */
  net: { currency: Currency; amount: string }[];
  atLoss: boolean;
  /** Company costs of the range that cover a shared one, so it is not counted twice (ADR-293). */
  linkedExpenses: number;
  /** Company costs of the range that look like a shared one but are not linked yet. */
  possibleDuplicates: number;
}

/** `GET /organizations/:id/reports/unit-profitability?from&to` (`finance.view`). */
export interface UnitProfitabilityReport {
  from: string;
  to: string;
  /** Units at a loss first, then the rest by plate. */
  units: UnitProfitability[];
  /** Units that have at least one cost in the range. */
  withCosts: number;
  /** Sum of the units' `possibleDuplicates`. */
  possibleDuplicates: number;
}
