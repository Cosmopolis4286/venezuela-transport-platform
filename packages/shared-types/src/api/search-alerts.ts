/**
 * "Avísame" on an empty search (ADR-177): a signed-in passenger asks to be told when a departure
 * appears between two stops on a day that has none. One alert per passenger, stops and day; it is
 * notified once and then closed. Guests have no way to be reached, so they cannot ask.
 */

export interface SearchAlert {
  id: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  /** The day searched (Venezuelan calendar date). */
  date: string;
  createdAt: string;
}

/** `POST /me/search-alerts` */
export interface CreateSearchAlertRequest {
  fromStopId: string;
  toStopId: string;
  date: string;
}

/** Alerts a passenger can have waiting at once. */
export const SEARCH_ALERT_MAX_ENTRIES = 20;
