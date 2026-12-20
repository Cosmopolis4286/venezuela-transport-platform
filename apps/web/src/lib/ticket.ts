import { toNetworkIso } from '@vtp/shared-types';

/**
 * Pure helpers for the ticket page: what is shown of a document, the calendar file, the text to
 * share and the refund policy in words. Kept apart from the page so they can be tested.
 */

/** `V-12••••78`: enough for the driver to match the passenger, not enough to copy from a screenshot. */
export function maskDocument(type: string, number: string): string {
  const clean = number.replace(/[^A-Za-z0-9]/g, '');
  if (clean.length <= 4) return `${type}-${clean}`;
  const hidden = '•'.repeat(Math.min(4, clean.length - 4));
  return `${type}-${clean.slice(0, 2)}${hidden}${clean.slice(-2)}`;
}

/** "48 h", "2 h", "30 min": the refund tiers count whole hours or quarters of an hour. */
export function hoursText(hours: number): string {
  if (hours >= 1) return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
  return `${Math.round(hours * 60)} min`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `20261219T090000Z`: an instant in the UTC form calendar files use. */
function icsInstant(iso: string): string {
  const d = new Date(Date.parse(iso));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

const escapeIcs = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** A one-event iCalendar file with a reminder an hour before the departure. */
export function ticketCalendar(input: {
  code: string;
  from: string;
  to: string;
  operator: string;
  departsAt: string;
  /** End of the event; one hour after the departure when unknown. */
  endsAt?: string | null;
  description: string;
  now?: Date;
}): string {
  const start = Date.parse(input.departsAt);
  const end = input.endsAt ? Date.parse(input.endsAt) : start + 3_600_000;
  const stamp = toNetworkIso(input.now ?? new Date());
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VTP//Reserva//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${input.code}@vtp`,
    `DTSTAMP:${icsInstant(stamp)}`,
    `DTSTART:${icsInstant(new Date(start).toISOString())}`,
    `DTEND:${icsInstant(new Date(end).toISOString())}`,
    `SUMMARY:${escapeIcs(`${input.from} → ${input.to} · ${input.operator}`)}`,
    `LOCATION:${escapeIcs(input.from)}`,
    `DESCRIPTION:${escapeIcs(input.description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(`${input.from} → ${input.to}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** `data:` link of a calendar file, so the page needs no script or route to download it. */
export const calendarHref = (ics: string): string =>
  `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;

/** WhatsApp link with a message; never carries the QR or the PIN. */
export const whatsappHref = (message: string): string =>
  `https://wa.me/?text=${encodeURIComponent(message)}`;
