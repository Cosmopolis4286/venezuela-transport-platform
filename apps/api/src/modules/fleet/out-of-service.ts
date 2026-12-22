import type { VehicleAvailability } from '@vtp/shared-types';

/** A change of state of a vehicle: it has been `availability` since `at` (ADR-146). */
export interface AvailabilityPoint {
  availability: VehicleAvailability;
  at: Date;
}

export interface Downtime {
  breakdownMs: number;
  maintenanceMs: number;
  /** Times it went from running to stopped inside the window. */
  stops: number;
}

/**
 * Time a vehicle spent broken down or in maintenance between `start` and `end`, from its log of
 * changes (ADR-196). `points` must be sorted oldest first; the state at `start` is the last change
 * at or before it (a vehicle with no earlier change was available).
 */
export function downtimeBetween(points: AvailabilityPoint[], start: Date, end: Date): Downtime {
  const result: Downtime = { breakdownMs: 0, maintenanceMs: 0, stops: 0 };
  let state: VehicleAvailability = 'available';
  for (const point of points) {
    if (point.at <= start) state = point.availability;
  }
  let cursor = start.getTime();
  const add = (until: number) => {
    const span = Math.max(0, until - cursor);
    if (state === 'breakdown') result.breakdownMs += span;
    if (state === 'maintenance') result.maintenanceMs += span;
    cursor = until;
  };
  for (const point of points) {
    if (point.at <= start || point.at >= end) continue;
    add(point.at.getTime());
    if (state === 'available' && point.availability !== 'available') result.stops += 1;
    state = point.availability;
  }
  add(end.getTime());
  return result;
}

/** Venezuela has no daylight saving time: the offset is always −04:00. */
export function monthBounds(month: string): { start: Date; end: Date } {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return {
    start: new Date(Date.UTC(year, number - 1, 1, 4)),
    end: new Date(Date.UTC(year, number, 1, 4)),
  };
}

/** Milliseconds to days with one decimal. */
export const toDays = (ms: number): number => Math.round(ms / 8_640_000) / 10;
