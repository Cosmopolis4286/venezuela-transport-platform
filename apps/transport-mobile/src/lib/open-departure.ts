import type { OpenDeparture } from '@vtp/shared-types';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** "hoy 06:30", "mañana 06:30" or "jueves 24/12 06:30": the ISO time already carries Venezuela's offset. */
export function openDepartureWhen(departure: OpenDeparture, today: string): string {
  const time = departure.departsAt.slice(11, 16);
  if (departure.serviceDate === today) return `hoy ${time}`;
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (departure.serviceDate === next.toISOString().slice(0, 10)) return `mañana ${time}`;
  const day = new Date(`${departure.serviceDate}T12:00:00Z`);
  const [, month, date] = departure.serviceDate.split('-');
  return `${WEEKDAYS[day.getUTCDay()]} ${date}/${month} ${time}`;
}
