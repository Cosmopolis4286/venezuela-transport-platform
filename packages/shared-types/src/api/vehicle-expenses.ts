import type { ExpenseKind } from './driver-tools.js';
import type { Currency } from './network.js';

/**
 * What a company spends on one of its vehicles (fuel, parts, tolls…), written by whoever handles
 * its money (ADR-288). It is the company's own record, unlike the drivers' private expenses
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
}

/** `GET /organizations/:id/reports/unit-profitability?from&to` (`finance.view`). */
export interface UnitProfitabilityReport {
  from: string;
  to: string;
  /** Units at a loss first, then the rest by plate. */
  units: UnitProfitability[];
  /** Units that have at least one cost in the range. */
  withCosts: number;
}
