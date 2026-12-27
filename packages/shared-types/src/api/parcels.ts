import type { Currency } from './network.js';

/**
 * Parcels (encomiendas, ADR-126): a bulk sent on a route of an operator, in the same vehicles that
 * carry passengers. The sender pays the operator in cash, at the counter or on delivery; the
 * platform records it, gives the sender a tracking code and the receiver a PIN, and counts it in the
 * operator's reports. No service fee yet and nothing is settled.
 */

export const PARCEL_SIZES = ['small', 'medium', 'large'] as const;
export type ParcelSize = (typeof PARCEL_SIZES)[number];
export const PARCEL_SIZE_LABELS: Record<ParcelSize, string> = {
  small: 'Pequeño (cabe en una mano)',
  medium: 'Mediano (una caja o un saco)',
  large: 'Grande (requiere dos personas)',
};

export const PARCEL_STATUSES = [
  'registered',
  'in_transit',
  'arrived',
  'delivered',
  'cancelled',
] as const;
export type ParcelStatus = (typeof PARCEL_STATUSES)[number];
export const PARCEL_STATUS_LABELS: Record<ParcelStatus, string> = {
  registered: 'Recibida',
  in_transit: 'En camino',
  arrived: 'Llegó al destino',
  delivered: 'Entregada',
  cancelled: 'Cancelada',
};

/** Who pays the operator: the sender when handing it over, or the receiver on delivery. */
export const PARCEL_PAYERS = ['sender', 'receiver'] as const;
export type ParcelPayer = (typeof PARCEL_PAYERS)[number];

export const PARCEL_DESCRIPTION_MAX = 200;

/** Next statuses an operator can move a parcel to (delivery has its own call, with the PIN). */
export const PARCEL_MOVES = ['in_transit', 'arrived', 'cancelled'] as const;
export type ParcelMove = (typeof PARCEL_MOVES)[number];

/** Which statuses each move starts from. */
export const PARCEL_MOVE_FROM: Record<ParcelMove, readonly ParcelStatus[]> = {
  in_transit: ['registered'],
  arrived: ['in_transit'],
  cancelled: ['registered', 'in_transit', 'arrived'],
};

/** `POST /organizations/:id/parcels` */
export interface CreateParcelRequest {
  routeId: string;
  /** Existing departure, or create/find one from scheduleId + serviceDate. */
  tripId?: string;
  /** Select a published departure even if no passenger has booked it yet. */
  scheduleId?: string;
  serviceDate?: string;
  fromStopId: string;
  toStopId: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  description: string;
  size: ParcelSize;
  /** What the operator charges, typed by whoever receives the parcel. */
  amount: string;
  currency: Currency;
  payer: ParcelPayer;
}

export interface Parcel {
  id: string;
  /** Tracking code the sender shares, e.g. `K7M3Q9XP`. */
  code: string;
  /** 4 digits the receiver shows to take the parcel; only the operator sees it. */
  pin: string;
  status: ParcelStatus;
  /** Concrete departure assigned to this parcel; null for legacy/unassigned parcels. */
  tripId: string | null;
  trip: { id: string; serviceDate: string; departsAt: string } | null;
  route: { id: string; name: string };
  from: { id: string; name: string; city: string };
  to: { id: string; name: string; city: string };
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  description: string;
  size: ParcelSize;
  amount: string;
  currency: Currency;
  payer: ParcelPayer;
  registeredAt: string;
  loadedAt: string | null;
  arrivedAt: string | null;
  deliveredAt: string | null;
  /** Actual cash collection, independent of delivery and payer. */
  collectedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface ParcelMoveRequest {
  to: ParcelMove;
  /** Required to cancel. */
  reason?: string;
}

export interface ParcelDeliverRequest {
  pin: string;
}

/** `GET /parcels/track/:code`: public, no names, phones or contents. */
/** Where the car carrying a parcel is (ADR-310): only on routes whose line shows its cars to the public. */
export interface ParcelLive {
  /** The public position, with the short lag of ADR-063. */
  position: { latitude: number; longitude: number; updatedAt: string };
  /** Approximate arrival at the parcel's destination, from the GPS progress; null when not reliable. */
  eta: { earliestAt: string; latestAt: string } | null;
}

export interface ParcelTracking {
  code: string;
  status: ParcelStatus;
  size: ParcelSize;
  operator: string;
  from: { name: string; city: string };
  to: { name: string; city: string };
  registeredAt: string;
  loadedAt: string | null;
  arrivedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  /** The route it travels (to draw its road); the car's position while it is on the way. */
  routeId: string;
  live: ParcelLive | null;
}

/** Characters of a tracking code: no 0/O/1/I/L, easy to read over the phone. */
export const PARCEL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PARCEL_CODE_LENGTH = 8;

/** Uppercase and strip spaces and dashes, so `k7m3-q9xp` finds `K7M3Q9XP`. */
export function normalizeParcelCode(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

/** Minimal cargo manifest visible only to the driver assigned to a concrete trip. */
export interface DriverParcel {
  id: string;
  code: string;
  description: string;
  size: ParcelSize;
  status: ParcelStatus;
  from: { id: string; name: string; city: string };
  to: { id: string; name: string; city: string };
  loadedAt: string | null;
  arrivedAt: string | null;
}
