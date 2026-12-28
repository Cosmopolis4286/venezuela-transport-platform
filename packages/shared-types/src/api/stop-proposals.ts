/**
 * A locality that is not in the catalog (ADR-320): an independent driver who is leaving for it
 * marks it on a map (coordinates, not text) and VTP reviews it: approve (it becomes a stop, in a
 * zone), merge into a stop that already exists, or reject. Until then it is only a proposal.
 */
import type { StopSummary } from './network.js';

export const STOP_PROPOSAL_STATUSES = ['pending', 'approved', 'merged', 'rejected'] as const;
export type StopProposalStatus = (typeof STOP_PROPOSAL_STATUSES)[number];

export const STOP_PROPOSAL_STATUS_LABELS: Record<StopProposalStatus, string> = {
  pending: 'En revisión',
  approved: 'Aprobada',
  merged: 'Ya existía',
  rejected: 'Rechazada',
};

/** Open proposals one person can have at once, so the queue is not flooded. */
export const MAX_PENDING_STOP_PROPOSALS = 5;
export const STOP_PROPOSAL_NOTE_MAX = 300;

/** A box around Venezuela, the quick first check of `insideVenezuela`. */
export const VENEZUELA_BOUNDS = {
  south: 0.6,
  north: 12.3,
  west: -73.4,
  east: -59.7,
} as const;

/**
 * The outline of mainland Venezuela as `[latitude, longitude]` pairs, about 15 km of detail
 * (Natural Earth, public domain, simplified). Coarse on purpose: it only tells a point on the sea
 * or in another country from a place in Venezuela.
 */
const VENEZUELA_OUTLINE: readonly (readonly [number, number])[] = [
  [11.78, -71.33],
  [11.54, -71.36],
  [11.42, -71.95],
  [10.97, -71.62],
  [10.45, -71.63],
  [9.87, -72.07],
  [9.07, -71.7],
  [9.14, -71.26],
  [9.86, -71.04],
  [10.21, -71.35],
  [10.97, -71.4],
  [11.38, -70.16],
  [11.85, -70.29],
  [12.16, -69.94],
  [11.46, -69.58],
  [11.44, -68.88],
  [10.89, -68.23],
  [10.55, -68.19],
  [10.55, -67.3],
  [10.65, -66.23],
  [10.2, -65.66],
  [10.08, -64.89],
  [10.39, -64.33],
  [10.64, -64.32],
  [10.7, -63.08],
  [10.72, -61.88],
  [10.42, -62.73],
  [9.95, -62.39],
  [9.87, -61.59],
  [9.38, -60.83],
  [8.58, -60.67],
  [8.6, -60.15],
  [8.37, -59.76],
  [7.78, -60.55],
  [7.42, -60.64],
  [7.04, -60.3],
  [6.86, -60.54],
  [6.7, -61.16],
  [6.23, -61.14],
  [5.96, -61.41],
  [5.2, -60.73],
  [4.92, -60.6],
  [4.54, -60.97],
  [4.16, -62.09],
  [4.01, -62.8],
  [3.77, -63.09],
  [4.02, -63.89],
  [4.15, -64.63],
  [4.06, -64.82],
  [3.8, -64.37],
  [3.13, -64.41],
  [2.5, -64.27],
  [2.41, -63.42],
  [2.2, -63.37],
  [1.92, -64.08],
  [1.49, -64.2],
  [1.33, -64.61],
  [1.1, -65.35],
  [0.79, -65.55],
  [0.72, -66.33],
  [1.25, -66.88],
  [2.25, -67.18],
  [2.6, -67.45],
  [2.82, -67.81],
  [3.32, -67.3],
  [3.54, -67.34],
  [3.84, -67.62],
  [4.5, -67.82],
  [5.22, -67.74],
  [5.56, -67.52],
  [6.1, -67.34],
  [6.27, -67.7],
  [6.15, -68.27],
  [6.21, -68.99],
  [6.1, -69.39],
  [6.96, -70.09],
  [7.09, -70.67],
  [6.99, -71.96],
  [7.34, -72.2],
  [7.42, -72.44],
  [7.63, -72.48],
  [8.0, -72.36],
  [8.41, -72.44],
  [8.63, -72.66],
  [9.09, -72.79],
  [9.15, -73.3],
  [9.74, -73.03],
  [10.45, -72.91],
  [10.82, -72.61],
  [11.11, -72.23],
  [11.61, -71.97],
];

/** Islands the outline leaves out: Margarita, Coche and Cubagua, La Tortuga, Los Roques, La Orchila, La Blanquilla, Los Testigos. */
const VENEZUELA_ISLANDS = [
  { south: 10.7, north: 11.25, west: -64.5, east: -63.7 },
  { south: 10.8, north: 11.15, west: -65.45, east: -65.15 },
  { south: 11.7, north: 12.05, west: -67.0, east: -66.5 },
  { south: 11.7, north: 11.95, west: -66.3, east: -65.9 },
  { south: 11.75, north: 11.95, west: -64.75, east: -64.5 },
  { south: 11.3, north: 11.5, west: -63.2, east: -62.85 },
] as const;

/** Degrees (about 17 km) a point may be outside the coarse outline and still count: border towns. */
const OUTLINE_TOLERANCE = 0.15;

/** Distance, in degrees, from a point to the segment `a`–`b`. */
function distanceToSegment(
  [lat, lon]: readonly [number, number],
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dLat = b[0] - a[0];
  const dLon = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((lat - a[0]) * dLat + (lon - a[1]) * dLon) / (dLat * dLat + dLon * dLon)),
  );
  return Math.hypot(lat - (a[0] + t * dLat), lon - (a[1] + t * dLon));
}

/**
 * Whether a point is in Venezuela, give or take the outline's detail: a slip on the map (the sea,
 * Colombia's interior, Guyana) is refused; towns on the border are accepted, and VTP staff review
 * every proposal anyway.
 */
export const insideVenezuela = (latitude: number, longitude: number): boolean => {
  if (!(
    latitude >= VENEZUELA_BOUNDS.south &&
    latitude <= VENEZUELA_BOUNDS.north &&
    longitude >= VENEZUELA_BOUNDS.west &&
    longitude <= VENEZUELA_BOUNDS.east
  )) {
    return false;
  }
  if (
    VENEZUELA_ISLANDS.some(
      (box) =>
        latitude >= box.south &&
        latitude <= box.north &&
        longitude >= box.west &&
        longitude <= box.east,
    )
  ) {
    return true;
  }
  const point = [latitude, longitude] as const;
  let inside = false;
  let nearest = Infinity;
  for (let i = 0; i < VENEZUELA_OUTLINE.length; i++) {
    const a = VENEZUELA_OUTLINE[i]!;
    const b = VENEZUELA_OUTLINE[(i + 1) % VENEZUELA_OUTLINE.length]!;
    if (a[0] > latitude !== b[0] > latitude) {
      const crossing = a[1] + ((latitude - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
      if (longitude < crossing) inside = !inside;
    }
    nearest = Math.min(nearest, distanceToSegment(point, a, b));
  }
  return inside || nearest <= OUTLINE_TOLERANCE;
};

/** `POST /api/v1/me/stop-proposals`. */
export interface StopProposalInput {
  name: string;
  city: string;
  state: string;
  address?: string | null;
  /** The marked point, WGS 84. */
  latitude: number;
  longitude: number;
  note?: string | null;
}

export interface StopProposal {
  id: string;
  name: string;
  city: string;
  state: string;
  address: string | null;
  latitude: number;
  longitude: number;
  note: string | null;
  status: StopProposalStatus;
  /** The reason it was rejected, or what the reviewer wants the proposer to know. */
  reviewNote: string | null;
  /** The stop it became (approved) or the one it was joined to (merged). */
  stop: StopSummary | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** What the review queue shows: who proposed it and the stops already near the point. */
export interface AdminStopProposal extends StopProposal {
  proposedBy: { id: string; name: string; email: string | null; phone: string | null };
  nearby: (StopSummary & { distanceKm: number })[];
}

/** `POST /api/v1/admin/stop-proposals/:id/approve`: fields left out keep the proposed values. */
export interface ApproveStopProposalInput {
  name?: string;
  city?: string;
  state?: string;
  /** Omitted: the zone whose area contains the point, if any; null: no zone. */
  zoneId?: string | null;
}

/** `POST /api/v1/admin/stop-proposals/:id/merge`: it already exists as this stop. */
export interface MergeStopProposalInput {
  stopId: string;
}

/** `POST /api/v1/admin/stop-proposals/:id/reject`. */
export interface RejectStopProposalInput {
  reason: string;
}

/**
 * `POST /api/v1/me/driving/provisional-departures` (ADR-322): the driver publishes a departure
 * today or in the next days to a locality they proposed and VTP has not decided yet. The
 * destination shows as «por confirmar» until VTP decides.
 */
export interface PublishProvisionalDepartureRequest {
  proposalId: string;
  /** An existing stop the car leaves from. */
  originStopId: string;
  /** `YYYY-MM-DD`: today or up to `DRIVER_CLAIM_AHEAD_DAYS - 1` days ahead. */
  date: string;
  /** `HH:MM` at the origin. */
  departureTime: string;
  seats: number;
  /** Price per seat in USD that the driver sets. */
  price: string;
}

/** The most a seat may cost on a provisional departure (a guard against a typo). */
export const PROVISIONAL_MAX_PRICE_USD = 200;
