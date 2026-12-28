import { DEFAULT_LOCALE, localTime, longDate, type Locale } from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** What the share message needs of a departure (a `DriverTrip`). */
export interface ShareableDeparture {
  scheduleId: string;
  serviceDate: string;
  departsAt: string;
  capacity: number;
  soldSeats: number;
  heldSeats: number;
  from: { id: string; city: string };
  to: { id: string; city: string };
}

/** The public booking page of the departure: anyone can buy from it, with no app or account. */
export function bookingPath(trip: ShareableDeparture): string {
  const query = new URLSearchParams({
    scheduleId: trip.scheduleId,
    date: trip.serviceDate,
    from: trip.from.id,
    to: trip.to.id,
  });
  return `/reservar?${query.toString()}`;
}

/**
 * The message a driver sends by WhatsApp (ADR-323): where, when, the free seats and the booking
 * link. It carries no personal data; the page checks the seats again when it opens.
 */
export function shareMessage(
  trip: ShareableDeparture,
  link: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = MESSAGES[locale].share;
  const free = Math.max(0, trip.capacity - trip.soldSeats - trip.heldSeats);
  const day = longDate(trip.serviceDate, locale);
  return [
    t.leaving(trip.from.city, trip.to.city),
    t.when(day, localTime(trip.departsAt)),
    free === 0 ? t.noSeats : free === 1 ? t.oneSeat : t.seatsLeft(free),
    t.book(link),
  ].join('\n');
}
