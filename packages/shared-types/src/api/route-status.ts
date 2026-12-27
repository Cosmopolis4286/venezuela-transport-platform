/**
 * «¿Está funcionando esta ruta hoy?» (ADR-308): one answer built from what the network already
 * knows: the line's «sin servicio» notice, closed dates, cancelled and delayed departures, the
 * schedule and the cars on the way. Public, for a published route.
 */

export const ROUTE_STATES = [
  'no_service',
  'running',
  'upcoming',
  'finished',
  'closed',
  'not_today',
] as const;
/**
 * `no_service`: the line announced it is not running. `running`: a car is on the way now.
 * `upcoming`: a departure is still ahead today. `finished`: today's departures are over.
 * `closed`: today is a closed date. `not_today`: the schedules do not run on this day.
 */
export type RouteState = (typeof ROUTE_STATES)[number];

export interface RouteDayStatus {
  routeId: string;
  state: RouteState;
  /** The line's reason when `no_service`, and since when (UTC ISO). */
  notice: { reason: string; since: string } | null;
  /** The next departure from the origin today (local ISO), delays included; null when none is left. */
  nextDepartureAt: string | null;
  /** Minutes the next departure was announced late (0 on time). */
  delayMinutes: number;
  /** Departures planned for today that have not been cancelled. */
  departuresToday: number;
  /** Departures today the line cancelled. */
  cancelledToday: number;
  /** Cars that left and have not arrived. */
  carsOnTheWay: number;
}
