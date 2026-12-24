import type { Payment } from './payments.js';

/** Reserving seats on a tourism departure and paying the platform for them (ADR-259). */
export const TOURISM_BOOKING_STATUSES = [
  'pending_payment',
  'confirmed',
  'cancelled',
  'expired',
] as const;
export type TourismBookingStatus = (typeof TOURISM_BOOKING_STATUSES)[number];

export const TOURISM_BOOKING_STATUS_LABELS: Record<TourismBookingStatus, string> = {
  pending_payment: 'Esperando el pago',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
  expired: 'Vencida',
};

export const TOURISM_BOOKING_MAX_SEATS = 10;
/** Seats stay held this long while the payment is pending (a reported payment extends it). */
export const TOURISM_PAYMENT_MINUTES = 120;

export interface TourismBooking {
  id: string;
  /** `TB-XXXXXX`: what the traveler shows. */
  code: string;
  status: TourismBookingStatus;
  seats: number;
  /** US$ per person at the time of booking. */
  unitPrice: string;
  total: string;
  currency: 'USD';
  contactName: string;
  contactPhone: string;
  offer: { id: string; slug: string; title: string; city: string; state: string; code: string };
  departure: { id: string; startsAt: string };
  /** Until when the seats are held while it waits for the payment. */
  paymentDueAt: string | null;
  createdAt: string;
  /** The latest payment attempt, if any. */
  payment: Payment | null;
}

/** `POST /me/tourism-bookings` */
export interface CreateTourismBookingRequest {
  departureId: string;
  seats: number;
  contactName: string;
  contactPhone: string;
}

/** A booking as staff see it in a departure's list. */
export interface AdminTourismBooking extends Omit<TourismBooking, 'payment'> {
  traveler: { name: string; email: string | null; phone: string | null };
  paid: boolean;
}
