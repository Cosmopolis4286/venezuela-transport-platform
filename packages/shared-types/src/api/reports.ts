import type { CashTotal } from './cash-sales.js';
import type { OrganizationType } from './organizations.js';
import type { ProblemKind, ProblemReportMetrics } from './problem-reports.js';
import type { Currency } from './network.js';

/**
 * Reports (read-only). Dates are Venezuelan calendar days, `YYYY-MM-DD`, both ends included.
 * Sales come from the settlement ledger (what was paid, minus cancellations); occupancy from the
 * seats of each departure.
 */

/** Longest range one report covers. */
export const MAX_REPORT_DAYS = 366;

/** `?from=2026-10-01&to=2026-10-31`; both optional (the last 30 days by default). */
export interface ReportRangeQuery {
  from?: string;
  to?: string;
}

export interface SalesFigures {
  currency: Currency;
  /** Paid bookings (cancelled ones included: they were sold). */
  bookings: number;
  /** Seats sold minus seats cancelled. */
  seats: number;
  /** Fares paid minus refunds. */
  gross: string;
  commission: string;
  earned: string;
  /** Paid bookings cancelled by the passenger in the range. */
  cancellations: number;
  /** Fares given back for those cancellations. */
  refunded: string;
  /** Of `seats`, those paid with trip packs (ADR-028). */
  packSeats: number;
}

export interface SalesReport {
  from: string;
  to: string;
  /** One per currency with sales, USD first. */
  totals: SalesFigures[];
  byRoute: (SalesFigures & { route: { id: string; name: string } })[];
  /** Only days with movement, oldest first. */
  byDay: (SalesFigures & { date: string })[];
  /** Passengers who paid the driver in cash (not in the figures above: no fee, not settled). */
  cash: {
    totals: CashTotal[];
    byRoute: (CashTotal & { route: { id: string; name: string } })[];
  };
}

export interface DepartureOccupancy {
  tripId: string;
  route: { id: string; name: string };
  serviceDate: string;
  /** Departure from the route's origin (Venezuelan ISO timestamp). */
  departsAt: string;
  capacity: number;
  /** Seats in paid bookings. */
  soldSeats: number;
  /** Of those, how many boarded. */
  boardedSeats: number;
  /** soldSeats / capacity, whole percent. */
  occupancy: number;
}

export interface OccupancyReport {
  from: string;
  to: string;
  /** Departures with at least one booking, oldest first. */
  departures: DepartureOccupancy[];
  byRoute: {
    route: { id: string; name: string };
    departures: number;
    capacity: number;
    soldSeats: number;
    boardedSeats: number;
    occupancy: number;
  }[];
}

/** A departure or arrival is on time when it is at most this many minutes after the schedule. */
export const PUNCTUAL_TOLERANCE_MINUTES = 10;

/**
 * A car counts as off its route (ADR-178) when its shared position is farther than this from the
 * line drawn between the route's stops, for at least `ROUTE_DEVIATION_MINUTES`. The line is
 * straight between stops, so the limit is generous: it points out likely detours, it proves nothing.
 */
export const ROUTE_DEVIATION_METERS = 3000;
export const ROUTE_DEVIATION_MINUTES = 3;

/** How one stop of a route was reached, from the drivers' "Llegué" marks (ADR-157). */
export interface StopPunctuality {
  stop: { id: string; name: string };
  /** Trips whose arrival at this stop was marked. */
  measured: number;
  onTime: number;
  /** Mean minutes after the schedule (negative: earlier), rounded. */
  avgDelayMinutes: number;
  worstDelayMinutes: number;
}

export interface RoutePunctuality {
  route: { id: string; name: string };
  /** Trips that left in the range (the driver marked the departure). */
  departures: number;
  /** Of those, the ones that left within the tolerance. */
  onTime: number;
  avgDelayMinutes: number;
  worstDelayMinutes: number;
  /** Stops after the origin, in route order; only those with marks. */
  stops: StopPunctuality[];
}

/** What passengers reported about the trips of one route in the range (ADR-160). */
export interface RouteComplaints {
  route: { id: string; name: string };
  total: number;
  byKind: Record<ProblemKind, number>;
}

/** Trips whose shared position left the route for a while in the range (ADR-178). */
export interface RouteDeviations {
  route: { id: string; name: string };
  /** Trips with at least one deviation. */
  trips: number;
  /** Separate times a car left the route (one trip can leave it more than once). */
  episodes: number;
  /** The farthest any car got from the route, in meters. */
  worstMeters: number;
}

/** `GET /organizations/:id/reports/punctuality` — schedule against what the drivers marked. */
export interface PunctualityReport {
  from: string;
  to: string;
  toleranceMinutes: number;
  routes: RoutePunctuality[];
  /** Passenger problem reports per route, by the trip's service date; most reported first. */
  complaints: RouteComplaints[];
  /**
   * Possible deviations per route, most trips first. Only trips whose driver shared the position
   * (the route's live map is on) and whose stops all have a location can show up here.
   */
  deviations: RouteDeviations[];
}

/** `GET /admin/metrics` — the whole platform in a range. */
export interface PlatformMetrics {
  from: string;
  to: string;
  sales: SalesFigures[];
  /** Sales by Venezuelan day and currency, only days with movement, oldest first (ADR-148). */
  salesByDay: (SalesFigures & { date: string })[];
  /** The operators that sold most, by currency, up to 10 each (ADR-148). */
  salesByOrganization: (SalesFigures & { organization: { id: string; name: string } })[];
  /** People who signed up and taxi or moto rides asked for, by day; only days with movement. */
  activityByDay: { date: string; newUsers: number; taxiRides: number }[];
  /** Refunds sent back by platform admins in the range, per payment currency. */
  refundsSent: { currency: string; count: number; amount: string }[];
  /** Waiting in the refund queue now. */
  refundsPending: number;
  newUsers: number;
  /** Organizations approved and active now, by type. */
  activeOrganizations: Record<OrganizationType, number>;
  taxiRides: { requested: number; completed: number; cancelledOrExpired: number };
  tripPacks: TripPackMetrics;
  /** Passengers' problem reports on bus and car trips (ADR-059). */
  problemReports: ProblemReportMetrics;
}

/** Trip packs the platform sold (ADR-028). */
export interface TripPackMetrics {
  /** Packs paid in the range, per pack currency: how many, their trips and what they brought. */
  sold: { currency: Currency; packs: number; trips: number; amount: string }[];
  /** Trips used in the range (minus those given back), and the fares owed for them to operators. */
  used: { currency: Currency; trips: number; fares: string }[];
  /**
   * Trips sold and not used yet, in active packs now: service the platform still owes, valued at
   * each pack's price per trip.
   */
  outstanding: { currency: Currency; trips: number; value: string }[];
  /** Trips lost in packs that expired in the range (the platform keeps their money). */
  expired: { currency: Currency; trips: number; value: string }[];
}
