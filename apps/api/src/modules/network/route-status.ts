import { NETWORK_UTC_OFFSET, toNetworkIso, type RouteState } from '@vtp/shared-types';
import { dayOfWeek } from './departures.js';

export interface StatusSchedule {
  id: string;
  /** `HH:MM` or `HH:MM:SS`. */
  departureTime: string;
  daysOfWeek: number[];
  validFrom: string;
  validUntil: string | null;
  headwayMinutes: number | null;
  lastDepartureTime: string | null;
}

export interface StatusTrip {
  scheduleId: string;
  cancelled: boolean;
  delayMinutes: number | null;
  departed: boolean;
  arrived: boolean;
}

export interface RouteStatusInput {
  now: Date;
  /** Today in Venezuela, `YYYY-MM-DD`. */
  today: string;
  notice: { reason: string; since: string } | null;
  /** Active schedules of the route. */
  schedules: StatusSchedule[];
  /** Schedule ids closed today (the whole route's closures count for every schedule). */
  closedScheduleIds: ReadonlySet<string>;
  /** Today's trips of the route that exist (they are created with the first booking or dispatch). */
  trips: StatusTrip[];
}

export interface RouteStatusResult {
  state: RouteState;
  nextDepartureAt: string | null;
  delayMinutes: number;
  departuresToday: number;
  cancelledToday: number;
  carsOnTheWay: number;
}

const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** The departure minutes (of the day, at the origin) a schedule has: one, or every unit of a frequency. */
function departureMinutes(schedule: StatusSchedule): number[] {
  const first = minutesOf(schedule.departureTime);
  if (schedule.headwayMinutes && schedule.lastDepartureTime) {
    const last = minutesOf(schedule.lastDepartureTime);
    if (last >= first) {
      const minutes: number[] = [];
      for (let m = first; m <= last; m += schedule.headwayMinutes) minutes.push(m);
      return minutes;
    }
  }
  return [first];
}

function runsToday(schedule: StatusSchedule, today: string): boolean {
  return (
    today >= schedule.validFrom &&
    (schedule.validUntil === null || today <= schedule.validUntil) &&
    schedule.daysOfWeek.includes(dayOfWeek(today))
  );
}

const iso = (today: string, minutes: number): string =>
  `${today}T${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00${NETWORK_UTC_OFFSET}`;

/** What today looks like for a route: pure, so every case is a test. */
export function routeStatusToday(input: RouteStatusInput): RouteStatusResult {
  const nowMinutes = minutesOf(toNetworkIso(input.now).slice(11, 16));
  const carsOnTheWay = input.trips.filter((t) => t.departed && !t.arrived && !t.cancelled).length;
  const cancelledSchedules = new Set(
    input.trips.filter((t) => t.cancelled).map((t) => t.scheduleId),
  );

  let departuresToday = 0;
  let cancelledToday = 0;
  let anyRunsToday = false;
  let next: { minutes: number; delay: number } | null = null;
  for (const schedule of input.schedules) {
    if (!runsToday(schedule, input.today)) continue;
    anyRunsToday = true;
    if (input.closedScheduleIds.has(schedule.id)) continue;
    const minutes = departureMinutes(schedule);
    if (cancelledSchedules.has(schedule.id)) {
      cancelledToday += minutes.length;
      continue;
    }
    departuresToday += minutes.length;
    const delay = input.trips.find((t) => t.scheduleId === schedule.id)?.delayMinutes ?? 0;
    for (const m of minutes) {
      // A departure announced late counts at its new time.
      const at = m + delay;
      if (at >= nowMinutes && (next === null || at < next.minutes + next.delay)) {
        next = { minutes: m, delay };
      }
    }
  }

  const base = { departuresToday, cancelledToday, carsOnTheWay };
  const nextAt = next ? iso(input.today, next.minutes + next.delay) : null;
  const delayMinutes = next?.delay ?? 0;
  if (input.notice) {
    return { ...base, state: 'no_service', nextDepartureAt: null, delayMinutes: 0 };
  }
  if (carsOnTheWay > 0) {
    return { ...base, state: 'running', nextDepartureAt: nextAt, delayMinutes };
  }
  if (!anyRunsToday) return { ...base, state: 'not_today', nextDepartureAt: null, delayMinutes: 0 };
  if (departuresToday === 0 && cancelledToday === 0) {
    return { ...base, state: 'closed', nextDepartureAt: null, delayMinutes: 0 };
  }
  if (nextAt) return { ...base, state: 'upcoming', nextDepartureAt: nextAt, delayMinutes };
  return { ...base, state: 'finished', nextDepartureAt: null, delayMinutes: 0 };
}
