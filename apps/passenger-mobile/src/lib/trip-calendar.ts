import type { Booking } from '@vtp/shared-types';

/** Reminders of the calendar event, in minutes before the departure: the day before and 2 hours. */
export const CALENDAR_REMINDERS_MINUTES = [-24 * 60, -2 * 60] as const;

/** What the phone's own calendar form is filled with (the passenger reviews and saves it). */
export interface TripCalendarEvent {
  title: string;
  startDate: string;
  endDate: string;
  location: string;
  notes: string;
  alarms: { relativeOffset: number }[];
}

/**
 * The calendar event of a paid booking: from the departure to the arrival, with the boarding stop
 * as the place, the booking code in the notes and reminders the day before and 2 hours before.
 * An arrival not after the departure (bad data) becomes one hour long so the form never opens empty.
 */
export function tripCalendarEvent(
  booking: Pick<Booking, 'code' | 'route' | 'from' | 'to' | 'trip'>,
  notes: string,
): TripCalendarEvent {
  const start = Date.parse(booking.trip.departsAt);
  const end = Date.parse(booking.trip.arrivesAt);
  return {
    title: `${booking.from.city} → ${booking.to.city}`,
    startDate: new Date(start).toISOString(),
    endDate: new Date(end > start ? end : start + 3_600_000).toISOString(),
    location: `${booking.from.name}, ${booking.from.city}`,
    notes,
    alarms: CALENDAR_REMINDERS_MINUTES.map((relativeOffset) => ({ relativeOffset })),
  };
}
