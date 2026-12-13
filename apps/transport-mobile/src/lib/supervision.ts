import type { TripManifest, TripSummary } from '@vtp/shared-types';

/** Passengers who ride (held or paid seats are in the manifest; cancelled ones are not boarded). */
export function boardingCount(manifest: Pick<TripManifest, 'passengers'>): {
  boarded: number;
  total: number;
} {
  const riding = manifest.passengers.filter((p) => p.bookingStatus !== 'cancelled');
  return { boarded: riding.filter((p) => p.boardedAt !== null).length, total: riding.length };
}

/** Where a trip stands, for the badge. */
export function tripProgress(t: Pick<TripSummary, 'cancellation' | 'departedAt' | 'arrivedAt'>): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  if (t.cancellation) return { label: 'Cancelada', tone: 'danger' };
  if (t.arrivedAt) return { label: 'Llegó', tone: 'success' };
  if (t.departedAt) return { label: 'En camino', tone: 'success' };
  return { label: 'Por salir', tone: 'neutral' };
}

/** Share of seats sold, 0 to 100. */
export function soldPercent(t: Pick<TripSummary, 'soldSeats' | 'capacity'>): number {
  return t.capacity > 0 ? Math.round((t.soldSeats / t.capacity) * 100) : 0;
}
