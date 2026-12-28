import {
  daysBetween,
  DEFAULT_LOCALE,
  localTime,
  longDate,
  vehicleName,
  type DriverTrip,
  type Locale,
} from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** "08:00 → 18:00", with "(+1)" when the trip arrives on a later day. */
export function tripHours(trip: Pick<DriverTrip, 'departsAt' | 'arrivesAt'>): string {
  const days = daysBetween(trip.departsAt, trip.arrivesAt);
  return `${localTime(trip.departsAt)} → ${localTime(trip.arrivesAt)}${days > 0 ? ` (+${days})` : ''}`;
}

/** "Jueves, 29 de octubre · 08:00 → 18:00". */
export function tripWhen(
  trip: Pick<DriverTrip, 'departsAt' | 'arrivesAt'>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const date = longDate(trip.departsAt, locale);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)} · ${tripHours(trip)}`;
}

/** "Vehículo AB123CD · Unidad 12 · 12 de 30 puestos ocupados". */
export function tripLoad(trip: DriverTrip, locale: Locale = DEFAULT_LOCALE): string {
  const t = MESSAGES[locale].trip;
  const vehicle = trip.vehicle ? t.withVehicle(vehicleName(trip.vehicle)) : t.noVehicle;
  return t.load(vehicle, trip.soldSeats + trip.heldSeats, trip.capacity);
}

/**
 * "Sale cuando se llena" (ADR-132): what the departure still needs, or null for a fixed time.
 * "Faltan 2 pasajeros pagados (mínimo 4)" / "Ya hay pasajeros suficientes (4 de 4): sale".
 */
export function tripFill(
  trip: Pick<DriverTrip, 'fillToDepart'>,
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  const fill = trip.fillToDepart;
  if (!fill) return null;
  const t = MESSAGES[locale].trip;
  if (fill.missing === 0) return t.fillEnough(fill.booked, fill.minPassengers);
  return t.fillMissing(fill.missing, fill.minPassengers);
}

/** "Jueves, 29 de octubre": the day of the trip (the hours go in the timeline). */
export function tripDay(
  trip: Pick<DriverTrip, 'departsAt'>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const date = longDate(trip.departsAt, locale);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)}`;
}
