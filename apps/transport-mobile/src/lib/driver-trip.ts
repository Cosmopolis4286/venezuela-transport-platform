import { daysBetween, localTime, longDate, vehicleName, type DriverTrip } from '@vtp/shared-types';

/** "08:00 → 18:00", with "(+1)" when the trip arrives on a later day. */
export function tripHours(trip: Pick<DriverTrip, 'departsAt' | 'arrivesAt'>): string {
  const days = daysBetween(trip.departsAt, trip.arrivesAt);
  return `${localTime(trip.departsAt)} → ${localTime(trip.arrivesAt)}${days > 0 ? ` (+${days})` : ''}`;
}

/** "Jueves, 29 de octubre · 08:00 → 18:00". */
export function tripWhen(trip: Pick<DriverTrip, 'departsAt' | 'arrivesAt'>): string {
  const date = longDate(trip.departsAt);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)} · ${tripHours(trip)}`;
}

/** "Vehículo AB123CD · Unidad 12 · 12 de 30 puestos ocupados". */
export function tripLoad(trip: DriverTrip): string {
  const vehicle = trip.vehicle ? `Vehículo ${vehicleName(trip.vehicle)}` : 'Sin vehículo asignado';
  return `${vehicle} · ${trip.soldSeats + trip.heldSeats} de ${trip.capacity} puestos ocupados`;
}

/**
 * "Sale cuando se llena" (ADR-132): what the departure still needs, or null for a fixed time.
 * "Faltan 2 pasajeros pagados (mínimo 4)" / "Ya hay pasajeros suficientes (4 de 4): sale".
 */
export function tripFill(trip: Pick<DriverTrip, 'fillToDepart'>): string | null {
  const fill = trip.fillToDepart;
  if (!fill) return null;
  if (fill.missing === 0) {
    return `Ya hay pasajeros suficientes (${fill.booked} de ${fill.minPassengers}): sale.`;
  }
  const people =
    fill.missing === 1 ? 'Falta 1 pasajero pagado' : `Faltan ${fill.missing} pasajeros pagados`;
  return `${people} (mínimo ${fill.minPassengers}) para que salga.`;
}

/** "Jueves, 29 de octubre": the day of the trip (the hours go in the timeline). */
export function tripDay(trip: Pick<DriverTrip, 'departsAt'>): string {
  const date = longDate(trip.departsAt);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)}`;
}
