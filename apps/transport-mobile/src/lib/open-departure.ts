import { DEFAULT_LOCALE, type Locale, type OpenDeparture } from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** "hoy 06:30", "mañana 06:30" or "jueves 24/12 06:30": the ISO time already carries Venezuela's offset. */
export function openDepartureWhen(
  departure: OpenDeparture,
  today: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const when = MESSAGES[locale].when;
  const time = departure.departsAt.slice(11, 16);
  if (departure.serviceDate === today) return `${when.todayLower} ${time}`;
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (departure.serviceDate === next.toISOString().slice(0, 10))
    return `${when.tomorrowLower} ${time}`;
  const day = new Date(`${departure.serviceDate}T12:00:00Z`);
  const [, month, date] = departure.serviceDate.split('-');
  return `${when.weekdays[day.getUTCDay()]} ${date}/${month} ${time}`;
}
