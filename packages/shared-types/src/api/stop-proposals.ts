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

/** A box around Venezuela: a point outside it is a slip of the finger on the map, not a place. */
export const VENEZUELA_BOUNDS = {
  south: 0.6,
  north: 12.3,
  west: -73.4,
  east: -59.7,
} as const;

export const insideVenezuela = (latitude: number, longitude: number): boolean =>
  latitude >= VENEZUELA_BOUNDS.south &&
  latitude <= VENEZUELA_BOUNDS.north &&
  longitude >= VENEZUELA_BOUNDS.west &&
  longitude <= VENEZUELA_BOUNDS.east;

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
