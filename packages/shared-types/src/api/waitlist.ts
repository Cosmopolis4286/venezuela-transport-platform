/**
 * Waitlist ("avísame cuando vuelva el servicio", ADR-129): a passenger asks to be told when a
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
