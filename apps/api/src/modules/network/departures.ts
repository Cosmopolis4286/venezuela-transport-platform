import { frequencyRuns, NETWORK_UTC_OFFSET } from '@vtp/shared-types';

const MINUTES_PER_DAY = 1440;
/** Longest allowed trip, so a search only has to look a few service days back. */
export const MAX_MINUTES_FROM_ORIGIN = 3 * MINUTES_PER_DAY;

export interface ScheduleWindow {
  /** `HH:MM` or `HH:MM:SS` (Postgres `time`). */
  departureTime: string;
  daysOfWeek: number[];
  validFrom: string;
  validUntil: string | null;
  /** Frequency service (ADR-032): a unit every `headwayMinutes` until `lastDepartureTime`. */
  headwayMinutes?: number | null;
  lastDepartureTime?: string | null;
}

export interface Occurrence {
  /** Day the vehicle leaves the route's origin. */
  serviceDate: string;
  /** Local ISO timestamps with the Venezuelan offset. */
  departsAt: string;
  arrivesAt: string;
  durationMinutes: number;
  /** Frequency service: the last unit of the day at the boarding stop, and its arrival. */
  lastDepartsAt: string | null;
  lastArrivesAt: string | null;
}

/** How many passengers a departure takes: one unit, or every unit of a frequency day. */
export function scheduleCapacity(schedule: ScheduleWindow & { seats: number }): number {
  return (
    schedule.seats *
    frequencyRuns(
      schedule.departureTime.slice(0, 5),
      schedule.lastDepartureTime?.slice(0, 5) ?? null,
      schedule.headwayMinutes ?? null,
    )
  );
}

/** First and last unit of the day at the stops (null `last…` for a single departure). */
function window(
  serviceDate: string,
  schedule: ScheduleWindow,
  fromOffset: number,
  toOffset: number,
): Omit<Occurrence, 'serviceDate' | 'durationMinutes'> {
  const start = minutesOfDay(schedule.departureTime);
  const last =
    schedule.headwayMinutes && schedule.lastDepartureTime
      ? minutesOfDay(schedule.lastDepartureTime)
      : null;
  return {
    departsAt: localTimestamp(serviceDate, start + fromOffset),
    arrivesAt: localTimestamp(serviceDate, start + toOffset),
    lastDepartsAt: last === null ? null : localTimestamp(serviceDate, last + fromOffset),
    lastArrivesAt: last === null ? null : localTimestamp(serviceDate, last + toOffset),
  };
}

/**
 * Whether the departure is gone from the boarding stop: its time has passed or, on a frequency
 * service (open ticket), the last unit of the day already left. Gone departures are neither listed
 * in a search nor bookable.
 */
export function hasLeft(
  occurrence: Pick<Occurrence, 'departsAt' | 'lastDepartsAt'>,
  now = Date.now(),
  /** How much later (or earlier) than scheduled the vehicle really runs, in ms (ADR-184). */
  shiftMs = 0,
): boolean {
  return Date.parse(occurrence.lastDepartsAt ?? occurrence.departsAt) + shiftMs <= now;
}

/**
 * How far the real run is from the schedule, in milliseconds: once the driver marked the
 * departure, the difference between the real and the scheduled origin time (negative if it left
 * early); before that, the delay the dispatcher announced. Every stop of the trip moves by it.
 */
export function runShiftMs(
  trip: { departsAt: Date; departedAt: Date | null; delayMinutes: number | null },
  /** A frequency day has many units under one trip: only an announced delay moves it. */
  frequency = false,
): number {
  return trip.departedAt && !frequency
    ? trip.departedAt.getTime() - trip.departsAt.getTime()
    : (trip.delayMinutes ?? 0) * 60_000;
}

/** `YYYY-MM-DD` plus `days`, on the calendar (no time zone involved). */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export { isCalendarDate } from '../../common/validators/is-calendar-date.js';

export function dayOfWeek(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** Shared with the web and mobile apps. */
export { todayInVenezuela } from '@vtp/shared-types';

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** Local timestamp `minutes` after midnight of `isoDate` (may roll into later days). */
function localTimestamp(isoDate: string, minutes: number): string {
  const days = Math.floor(minutes / MINUTES_PER_DAY);
  const rest = minutes - days * MINUTES_PER_DAY;
  const hh = String(Math.floor(rest / 60)).padStart(2, '0');
  const mm = String(rest % 60).padStart(2, '0');
  return `${addDays(isoDate, days)}T${hh}:${mm}:00${NETWORK_UTC_OFFSET}`;
}

function runsOn(schedule: ScheduleWindow, serviceDate: string): boolean {
  return (
    serviceDate >= schedule.validFrom &&
    (schedule.validUntil === null || serviceDate <= schedule.validUntil) &&
    schedule.daysOfWeek.includes(dayOfWeek(serviceDate))
  );
}

/**
 * Departures of `schedule` that leave the stop `fromOffset` minutes after the origin on `date`
 * (local), arriving at the stop `toOffset` minutes after the origin.
 *
 * A bus that leaves Caracas at 22:00 reaches a stop 3 hours down the road the next day, so the
 * service date can be up to three days before the requested date.
 */
export function occurrencesOn(
  date: string,
  schedule: ScheduleWindow,
  fromOffset: number,
  toOffset: number,
): Occurrence[] {
  const start = minutesOfDay(schedule.departureTime);
  const atStop = start + fromOffset;
  const daysLater = Math.floor(atStop / MINUTES_PER_DAY);
  const serviceDate = addDays(date, -daysLater);
  if (!runsOn(schedule, serviceDate)) return [];
  return [
    {
      serviceDate,
      ...window(serviceDate, schedule, fromOffset, toOffset),
      durationMinutes: toOffset - fromOffset,
    },
  ];
}

/** The same trip seen from its service date (bookings know the date the vehicle leaves). */
export function occurrenceOnServiceDate(
  serviceDate: string,
  schedule: ScheduleWindow,
  fromOffset: number,
  toOffset: number,
): Occurrence | null {
  if (!runsOn(schedule, serviceDate)) return null;
  return {
    serviceDate,
    ...window(serviceDate, schedule, fromOffset, toOffset),
    durationMinutes: toOffset - fromOffset,
  };
}
