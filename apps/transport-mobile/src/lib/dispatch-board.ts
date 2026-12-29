import {
  DEFAULT_LOCALE,
  type DispatchBoard,
  type DispatchDeparture,
  type Locale,
} from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** The day after (or before) a `YYYY-MM-DD` date. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Vehicles that fit a departure: same mode, and the same seat map or none. */
export function fittingVehicles(
  board: DispatchBoard,
  departure: DispatchDeparture,
): DispatchBoard['vehicles'] {
  return board.vehicles.filter(
    (v) =>
      v.mode === departure.mode &&
      (v.seatLayoutId === null ||
        departure.seatLayoutId === null ||
        v.seatLayoutId === departure.seatLayoutId),
  );
}

export function driverName(
  d: { firstName: string | null; lastName: string | null },
  locale: Locale = DEFAULT_LOCALE,
): string {
  return [d.firstName, d.lastName].filter(Boolean).join(' ') || MESSAGES[locale].noName;
}

/** Where a departure stands, for the badge. */
export function departureState(
  d: DispatchDeparture,
  locale: Locale = DEFAULT_LOCALE,
): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const s = MESSAGES[locale].tripState;
  if (d.cancellation) return { label: s.cancelled, tone: 'danger' };
  if (d.arrivedAt) return { label: s.arrived, tone: 'success' };
  if (d.departedAt) return { label: s.onRoad, tone: 'success' };
  if (!d.vehicle || !d.driver) return { label: s.unassigned, tone: 'warning' };
  return { label: s.assigned, tone: 'neutral' };
}

/** "Caracas → Valencia" as its two ends; a name without an arrow gives the whole name and ''. */
export function routeEnds(name: string): { from: string; to: string } {
  const parts = name.split(/\s*(?:→|->)\s*/);
  if (parts.length < 2) return { from: name, to: '' };
  return { from: parts[0]!, to: parts[parts.length - 1]! };
}
