import type { Currency } from './network.js';

/**
 * Closing a trip (ADR-186): the driver declares the cash they hold and the API compares it with
 * what the system knows (cash reservations collected on boarding and cash sales recorded that
 * day), the manifest and the boardings. Anything that does not match is a discrepancy the line
 * reviews; nothing here moves money.
 */
export interface CashAmount {
  currency: Currency;
  amount: string;
}

/** `POST /organizations/:id/trips/:tripId/close` */
export interface CloseTripRequest {
  /** The cash the driver holds for this trip, per currency (an empty list: none). */
  declaredCash: CashAmount[];
  notes?: string;
}

export const TRIP_CLOSURE_DISCREPANCIES = [
  /** The driver declared less cash than the system expects. */
  'cash_short',
  /** The driver declared more cash than the system expects (cash taken without a record). */
  'cash_over',
  /** Cash reservations whose passenger never boarded: money or a no-show to explain. */
  'unboarded_cash_bookings',
] as const;
export type TripClosureDiscrepancyKind = (typeof TRIP_CLOSURE_DISCREPANCIES)[number];

export const TRIP_CLOSURE_DISCREPANCY_LABELS: Record<TripClosureDiscrepancyKind, string> = {
  cash_short: 'Falta efectivo',
  cash_over: 'Sobra efectivo',
  unboarded_cash_bookings: 'Reservas de pago a bordo sin abordar',
};

export interface TripClosureDiscrepancy {
  kind: TripClosureDiscrepancyKind;
  /** Cash discrepancies: the currency and the (positive) difference. */
  currency: Currency | null;
  amount: string | null;
  /** `unboarded_cash_bookings`: how many bookings. */
  count: number | null;
}

export type TripClosureStatus = 'balanced' | 'review' | 'reviewed';

export interface TripClosure {
  id: string;
  tripId: string;
  serviceDate: string;
  route: { id: string; name: string };
  closedAt: string;
  closedBy: string | null;
  /** Passengers on the manifest (paid, active), those who boarded, and those who did not. */
  manifest: { passengers: number; boarded: number; noShow: number };
  /** What the system expects the driver to hold, per currency. */
  expectedCash: CashAmount[];
  declaredCash: CashAmount[];
  discrepancies: TripClosureDiscrepancy[];
  status: TripClosureStatus;
  notes: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
}

/** `POST /organizations/:id/trip-closures/:closureId/review` */
export interface ReviewTripClosureRequest {
  notes: string;
}
