import { localTime, longDate, type Booking } from '@vtp/shared-types';

/** `20261224T100000Z` from an ISO timestamp with offset. */
const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

const escape = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds a content line at 75 characters, as the format asks. */
function fold(line: string): string {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    parts.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  parts.push(rest);
  return parts.join('\r\n');
}

/** The trip as an `.ics` event, with a reminder two hours before. */
export function bookingCalendar(booking: Booking, now = new Date()): string {
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const seats = booking.passengers.map((p) => p.seatNumber).join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VTP//Portal del pasajero//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:booking-${booking.id}@vtp`,
    `DTSTAMP:${icsDate(now.toISOString())}`,
    `DTSTART:${icsDate(booking.trip.departsAt)}`,
    `DTEND:${icsDate(booking.trip.arrivesAt)}`,
    `SUMMARY:${escape(`Viaje ${booking.from.name} → ${booking.to.name}`)}`,
    `LOCATION:${escape(booking.from.name)}`,
    `DESCRIPTION:${escape(
      `${operator} · reserva ${booking.code}${seats ? ` · puestos ${seats}` : ''}`,
    )}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(`Tu viaje a ${booking.to.name} sale en 2 horas`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** A message to send a friend or relative: where and when, never the ticket. */
export function shareText(booking: Booking): string {
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const day = longDate(booking.trip.departsAt, 'es');
  return `Voy de ${booking.from.name} a ${booking.to.name} el ${day} a las ${localTime(booking.trip.departsAt)} con ${operator}.`;
}

/** «Sale en 3 h 20 min», «Sale en 12 min», «Sale ahora»; null once it has left. */
export function countdown(minutes: number): string | null {
  if (minutes < -5) return null;
  if (minutes <= 0) return 'Sale ahora';
  if (minutes < 60) return `Sale en ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return `Sale en ${hours} h${rest ? ` ${rest} min` : ''}`;
  }
  const days = Math.floor(hours / 24);
  return `Sale en ${days} ${days === 1 ? 'día' : 'días'}`;
}
