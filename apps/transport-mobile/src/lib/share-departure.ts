import { localTime, longDate } from '@vtp/shared-types';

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
export function shareMessage(trip: ShareableDeparture, link: string): string {
  const free = Math.max(0, trip.capacity - trip.soldSeats - trip.heldSeats);
  const day = longDate(trip.serviceDate, 'es');
  return [
    `Salgo de ${trip.from.city} a ${trip.to.city}.`,
    `${day} a las ${localTime(trip.departsAt)}.`,
    free === 0 ? 'No quedan puestos.' : free === 1 ? 'Queda 1 puesto.' : `Quedan ${free} puestos.`,
    `Reserva aquí: ${link}`,
  ].join('\n');
}
