import type { DispatchBoard, DispatchDeparture } from '@vtp/shared-types';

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

export function driverName(d: { firstName: string | null; lastName: string | null }): string {
  return [d.firstName, d.lastName].filter(Boolean).join(' ') || 'Sin nombre';
}

/** Where a departure stands, for the badge. */
export function departureState(d: DispatchDeparture): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  if (d.cancellation) return { label: 'Cancelada', tone: 'danger' };
  if (d.arrivedAt) return { label: 'Llegó', tone: 'success' };
  if (d.departedAt) return { label: 'En camino', tone: 'success' };
  if (!d.vehicle || !d.driver) return { label: 'Sin asignar', tone: 'warning' };
  return { label: 'Asignada', tone: 'neutral' };
}

/** "Caracas → Valencia" as its two ends; a name without an arrow gives the whole name and ''. */
export function routeEnds(name: string): { from: string; to: string } {
  const parts = name.split(/\s*(?:→|->)\s*/);
  if (parts.length < 2) return { from: name, to: '' };
  return { from: parts[0]!, to: parts[parts.length - 1]! };
}
