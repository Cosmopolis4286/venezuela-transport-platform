import type { TourismItem } from './tourism.js';

/** Dated departures of a tourism offer, with a seat limit (ADR-254). */
export const TOURISM_DEPARTURE_STATUSES = ['open', 'cancelled'] as const;
export type TourismDepartureStatus = (typeof TOURISM_DEPARTURE_STATUSES)[number];

export const TOURISM_DEPARTURE_STATUS_LABELS: Record<TourismDepartureStatus, string> = {
  open: 'Abierta',
  cancelled: 'Cancelada',
};

export const TOURISM_DEPARTURE_CAPACITY_MAX = 200;

export interface TourismDeparture {
  id: string;
  itemId: string;
  /** ISO instant. */
  startsAt: string;
  capacity: number;
  /** Seats already sold or held. */
  booked: number;
  /** `capacity - booked`, never below zero. */
  available: number;
  /** US$ per person for this date: its own price, else the offer's «desde»; null: ask. */
  price: string | null;
  /** The departure's own price, when it has one. */
  ownPrice: string | null;
  status: TourismDepartureStatus;
}

export interface SaveTourismDepartureRequest {
  startsAt: string;
  capacity: number;
  /** US$ per person; null: use the offer's price. */
  price: string | null;
  status: TourismDepartureStatus;
}

/** Whether people can still choose this departure. */
export function departureIsBookable(departure: TourismDeparture, now = new Date()): boolean {
  return (
    departure.status === 'open' &&
    departure.available > 0 &&
    new Date(departure.startsAt).getTime() > now.getTime()
  );
}

/** One departure with its offer, for the booking form. */
export interface TourismDepartureDetail {
  departure: TourismDeparture;
  offer: TourismItem;
}
