/**
 * Waitlist ("avísame cuando vuelva el servicio", ADR-131): a passenger asks to be told when a
 * route that is not running (ADR-058) runs again. One entry per passenger and route; it is
 * notified once and then closed.
 */

export interface WaitlistEntry {
  routeId: string;
  routeName: string;
  organizationName: string;
  /** Why the route is not running now; null when it already runs again. */
  notice: { reason: string; since: string } | null;
  joinedAt: string;
}

/** `POST /me/waitlist` */
export interface JoinWaitlistRequest {
  routeId: string;
}

export const WAITLIST_MAX_ENTRIES = 20;

/** How long a route that already ran again stays in "Ya volvieron" before it is dropped. */
export const WAITLIST_HISTORY_DAYS = 14;

/** `GET /me/waitlist/suggestions` returns at most this many routes. */
export const WAITLIST_SUGGESTIONS_MAX = 10;

/** `GET /me/waitlist/resumed`: a route the passenger waited for that runs again, and was told. */
export interface WaitlistResumedEntry {
  routeId: string;
  routeName: string;
  organizationName: string;
  joinedAt: string;
  /** When the passenger was told it runs again. */
  notifiedAt: string;
}

/** `GET /me/waitlist/suggestions`: routes not running now that the passenger is not waiting for. */
export interface WaitlistSuggestion {
  routeId: string;
  routeName: string;
  organizationName: string;
  notice: { reason: string; since: string };
}
