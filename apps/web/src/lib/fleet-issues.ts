import { VEHICLE_AVAILABILITY_LABELS, type FleetVehicle } from '@vtp/shared-types';

const DAY_MS = 86_400_000;

/** Whole days between two instants (never negative). */
export function daysBetween(from: string, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - Date.parse(from)) / DAY_MS));
}

const sinceText = (days: number) =>
  days === 0 ? 'desde hoy' : days === 1 ? 'desde ayer' : `desde hace ${days} días`;

/** Whole days from `today` (YYYY-MM-DD) to a paper's last valid day; negative once expired. */
export function daysToExpiry(expiresOn: string, today: string): number {
  return Math.round(
    (Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS,
  );
}

/**
 * One line saying what keeps a vehicle from running: its state (with the dispatcher's note) and
 * the papers that are expired or about to be. Empty when there is nothing to fix.
 */
export function vehicleIssues(vehicle: FleetVehicle, now: Date, today: string): string[] {
  if (vehicle.archived || !vehicle.active) return [];
  const issues: string[] = [];
  if (vehicle.availability !== 'available') {
    const since = vehicle.availabilitySince
      ? ` ${sinceText(daysBetween(vehicle.availabilitySince, now))}`
      : '';
    const note = vehicle.availabilityNote ? `: ${vehicle.availabilityNote}` : '';
    issues.push(`${VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}${since}${note}`);
  }
  const expired = vehicle.documents.filter((d) => d.status === 'expired').length;
  if (expired > 0) issues.push(expired === 1 ? '1 papel vencido' : `${expired} papeles vencidos`);
  const soon = vehicle.documents
    .filter((d) => d.status === 'expiring')
    .map((d) => daysToExpiry(d.expiresOn, today))
    .sort((a, b) => a - b);
  if (soon.length > 0) {
    const first = soon[0]!;
    const when = first <= 0 ? 'vence hoy' : first === 1 ? 'vence mañana' : `vence en ${first} días`;
    issues.push(
      soon.length === 1
        ? `1 papel ${when}`
        : `${soon.length} papeles por vencer, el primero ${when}`,
    );
  }
  return issues;
}
