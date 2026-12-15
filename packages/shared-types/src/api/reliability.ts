/**
 * Reliability of a line (cumplimiento): of the departures that had paying passengers in the last
 * `RELIABILITY_WINDOW_DAYS` days, how many actually ran. Public, so passengers know which line
 * to trust and operators are encouraged to keep their word (ADR-131).
 */
export const RELIABILITY_WINDOW_DAYS = 30;

/** Fewer departures than this say nothing: no percentage is shown. */
export const RELIABILITY_MIN_TRIPS = 5;

export const RELIABILITY_LEVELS = ['high', 'medium', 'low'] as const;
export type ReliabilityLevel = (typeof RELIABILITY_LEVELS)[number];

export const RELIABILITY_LEVEL_LABELS: Record<ReliabilityLevel, string> = {
  high: 'Muy cumplidor',
  medium: 'Cumple casi siempre',
  low: 'Falla seguido',
};

export interface Reliability {
  windowDays: number;
  /** Past departures with paying passengers in the window. */
  trips: number;
  /** Ran: the driver marked the departure or a ticket was scanned. */
  completed: number;
  /** The company cancelled them (passengers were refunded). */
  cancelled: number;
  /** Neither ran nor were cancelled. */
  missed: number;
  /** `completed / trips` in percent, whole number; null with too few departures. */
  rate: number | null;
  level: ReliabilityLevel | null;
}

/** 90 % or more is high, 70 % or more is medium. */
export function reliabilityLevel(rate: number): ReliabilityLevel {
  return rate >= 90 ? 'high' : rate >= 70 ? 'medium' : 'low';
}

export function computeReliability(counts: {
  trips: number;
  completed: number;
  cancelled: number;
}): Reliability {
  const { trips, completed, cancelled } = counts;
  const enough = trips >= RELIABILITY_MIN_TRIPS;
  const rate = enough ? Math.round((completed / trips) * 100) : null;
  return {
    windowDays: RELIABILITY_WINDOW_DAYS,
    trips,
    completed,
    cancelled,
    missed: Math.max(0, trips - completed - cancelled),
    rate,
    level: rate === null ? null : reliabilityLevel(rate),
  };
}

/** `GET /organizations/:id/reports/reliability`: what the public sees of this company, per route. */
export interface OrganizationReliability {
  overall: Reliability;
  routes: { routeId: string; routeName: string; reliability: Reliability }[];
}
