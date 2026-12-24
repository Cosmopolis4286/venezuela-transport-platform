import type { DispatchDeparture } from '@vtp/shared-types';

/** Where a departure stands for the dispatcher, from what needs doing to what is over. */
export const DISPATCH_STATES = [
  'unassigned',
  'unavailable',
  'unconfirmed',
  'confirmed',
  'departed',
  'cancelled',
] as const;
export type DispatchState = (typeof DISPATCH_STATES)[number];

export const DISPATCH_STATE_LABELS: Record<DispatchState, string> = {
  unassigned: 'Por asignar',
  unavailable: 'Vehículo no disponible',
  unconfirmed: 'Pendiente de confirmar',
  confirmed: 'Confirmada',
  departed: 'En ruta o terminada',
  cancelled: 'Cancelada',
};

export function stateOf(d: DispatchDeparture): DispatchState {
  if (d.cancellation) return 'cancelled';
  if (d.departedAt) return 'departed';
  if (d.operationalStatus === 'vehicle_unavailable') return 'unavailable';
  if (!d.vehicle || !d.driver) return 'unassigned';
  return d.operationalStatus === 'confirmed' ? 'confirmed' : 'unconfirmed';
}

/** What the dispatcher still has to do something about. */
export const needsAction = (d: DispatchDeparture) => {
  const state = stateOf(d);
  return state === 'unassigned' || state === 'unavailable' || state === 'unconfirmed';
};

const overlaps = (a: DispatchDeparture, b: DispatchDeparture) =>
  Date.parse(a.departsAt) < Date.parse(b.arrivesAt) &&
  Date.parse(b.departsAt) < Date.parse(a.arrivesAt);

/**
 * Vehicles and drivers already on another trip that overlaps this one (cancelled and finished
 * ones do not count): id → that other departure. The API refuses a double booking anyway; this
 * lets the list say so before saving.
 */
export function busyOnOthers(
  departure: DispatchDeparture,
  all: DispatchDeparture[],
): { vehicles: Map<string, DispatchDeparture>; drivers: Map<string, DispatchDeparture> } {
  const vehicles = new Map<string, DispatchDeparture>();
  const drivers = new Map<string, DispatchDeparture>();
  for (const other of all) {
    if (
      (other.scheduleId === departure.scheduleId && other.serviceDate === departure.serviceDate) ||
      other.cancellation ||
      other.arrivedAt ||
      !overlaps(departure, other)
    ) {
      continue;
    }
    if (other.vehicle) vehicles.set(other.vehicle.id, other);
    if (other.driver) drivers.set(other.driver.userId, other);
  }
  return { vehicles, drivers };
}
