/**
 * A day a route (or one of its departures) does not run, set ahead of time: a holiday, a road
 * closed, a strike (ADR-085). `serviceDate` is the day the vehicle leaves the route's origin.
 * Searches, bookings, the dispatch board and the GTFS feed skip it. `GET|POST
 * /organizations/:id/routes/:routeId/closures`, `DELETE …/closures/:closureId`.
 */
export interface ScheduleClosure {
  id: string;
  routeId: string;
  /** Null: every departure of the route that day. */
  scheduleId: string | null;
  serviceDate: string;
  reason: string;
  createdAt: string;
}

export interface CreateClosureRequest {
  serviceDate: string;
  scheduleId?: string;
  reason: string;
}

export const CLOSURE_REASON_MIN = 3;
export const CLOSURE_REASON_MAX = 120;
/** A closure can be set at most this many days ahead. */
export const CLOSURE_MAX_DAYS_AHEAD = 366;
