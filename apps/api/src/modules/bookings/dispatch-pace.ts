/**
 * Cancelling or moving departures changes many passengers' plans (and refunds money): one account
 * may do it this many times in the window. A stolen or misused account cannot empty a day.
 */
export const DISPATCH_ACTIONS_WINDOW_MS = 10 * 60_000;
export const MAX_DISPATCH_ACTIONS_PER_WINDOW = 5;
/** The audit actions that count toward the limit. */
export const DISPATCH_PACE_ACTIONS = ['trip.cancelled', 'trip.passengers_moved'];

/** True when the account already did as many as it may in the window. */
export const isOverDispatchPace = (recent: number): boolean =>
  recent >= MAX_DISPATCH_ACTIONS_PER_WINDOW;
