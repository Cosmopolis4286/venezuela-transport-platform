import type { RefundTier } from './settlements.js';
import type { Payment, PaymentCurrency } from './payments.js';

/** Reserving seats on a tourism departure and paying the platform for them (ADR-262). */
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
  /** The traveler's opinion of the trip, once given (ADR-265). */
  review: { rating: number; comment: string | null } | null;
  /** The departure has happened and the booking is paid: the traveler may review it. */
  canReview: boolean;
}

/** `POST /me/tourism-bookings` */
export interface CreateTourismBookingRequest {
  departureId: string;
  seats: number;
  contactName: string;
  contactPhone: string;
}

/** A booking as staff see it in a departure's list. */
export interface AdminTourismBooking extends Omit<
  TourismBooking,
  'payment' | 'review' | 'canReview'
> {
  traveler: { name: string; email: string | null; phone: string | null };
  paid: boolean;
}

/** `POST /admin/tourism-bookings/:id/refund`: cancel seats of a paid booking and refund a share. */
export interface RefundTourismBookingRequest {
  /** Share of the cancelled seats' price sent back, 0 to 100 (0: cancel and keep the money). */
  refundPercent: number;
  /** Seats to cancel; omitted: the whole booking. A partial refund can happen once per booking. */
  seats?: number;
}

export const TOURISM_REVIEW_COMMENT_MAX = 1000;
export const TOURISM_REVIEW_REPLY_MAX = 600;

/** `POST /me/tourism-bookings/:id/review` */
export interface CreateTourismReviewRequest {
  /** 1 to 5. */
  rating: number;
  comment?: string;
}

/** A published opinion; the traveler shows as first name and last initial. */
export interface TourismReview {
  id: string;
  rating: number;
  comment: string | null;
  author: string;
  createdAt: string;
  /** What the operator or the platform answered, if anything. */
  reply: string | null;
}

/** `PUT .../reviews/:id/reply`: an empty reply removes it. */
export interface ReplyTourismReviewRequest {
  reply: string;
}

/** `GET /tourism/:slug/reviews` */
export interface TourismReviews {
  /** Average rating, one decimal; null without reviews. */
  average: number | null;
  count: number;
  reviews: TourismReview[];
}

/** `GET /admin/tourism/:id/reviews`: every review, hidden ones included. */
export interface AdminTourismReview extends TourismReview {
  hidden: boolean;
  bookingCode: string;
}

/**
 * What a traveler gets back when they cancel a paid booking, by hours left before the departure
 * (ADR-267): all of it up to 72 h before, half up to 24 h before, nothing after.
 */
export const TOURISM_REFUND_TIERS: readonly RefundTier[] = [
  { hoursBefore: 72, percent: 100 },
  { hoursBefore: 24, percent: 50 },
];

/** `GET /me/tourism-bookings/:id/cancellation` */
export interface TourismCancellationQuote {
  cancellable: boolean;
  /** Why not (already refunded, departed...), when `cancellable` is false. */
  reason: string | null;
  refundPercent: number;
  /** What would come back: the share of the price paid. */
  refund: { amount: string; currency: PaymentCurrency } | null;
  tiers: RefundTier[];
}
