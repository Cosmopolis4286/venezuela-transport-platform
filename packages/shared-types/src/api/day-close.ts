import type { CashAmount, TripClosureStatus } from './trip-closures.js';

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
}

/** `GET /organizations/:id/reports/day-close?date=` (`finance.view`). */
export interface DayClose {
  date: string;
  units: DayCloseUnit[];
  /** Cash sales of the day that could not be tied to a trip: in no closing (ADR-190). */
  unassignedCash: CashAmount[];
}
