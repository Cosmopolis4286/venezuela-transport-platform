/** What PostgreSQL announces on the `booking_events` channel (migration 0174): ids only. */
export type BookingEvent =
  /** A booking or its payment changed (`tripId` is null when only the payment is known). */
  | { kind: 'booking'; bookingId: string; tripId: string | null }
  /** A trip changed status, or its car sent a new position. */
  | { kind: 'trip'; tripId: string }
  /** The listening connection dropped and came back: anything may have changed. */
  | { kind: 'resync' };

/** Reads a NOTIFY payload; anything unexpected is dropped. */
export function parseBookingEvent(payload: string | undefined): BookingEvent | null {
  if (!payload) return null;
  try {
    const raw = JSON.parse(payload) as Record<string, unknown>;
    if (raw.k === 'booking' && typeof raw.id === 'string') {
      return {
        kind: 'booking',
        bookingId: raw.id,
        tripId: typeof raw.t === 'string' ? raw.t : null,
      };
    }
    if (raw.k === 'trip' && typeof raw.t === 'string') return { kind: 'trip', tripId: raw.t };
    return null;
  } catch {
    return null;
  }
}

/** The passenger's booking, its payment, its trip or the car on that trip changed. */
export function concernsBooking(
  event: BookingEvent,
  booking: { bookingId: string; tripId: string },
): boolean {
  if (event.kind === 'resync') return true;
  if (event.kind === 'booking') return event.bookingId === booking.bookingId;
  return event.tripId === booking.tripId;
}
