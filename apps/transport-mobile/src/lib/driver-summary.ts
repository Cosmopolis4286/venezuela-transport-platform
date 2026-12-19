import { formatPaymentAmount, type Currency, type DriverSummary } from '@vtp/shared-types';

/** Bar heights (0 to `max` px) for values, tallest first at `max`; a non-zero value shows at least 4 px. */
export function barHeights(values: number[], max = 64): number[] {
  const top = Math.max(...values, 0);
  return values.map((v) => (v <= 0 || top <= 0 ? 0 : Math.max(4, Math.round((v / top) * max))));
}

/** "3 viajes · 12 pasajeros · 5 carreras: USD 12.50" — only what happened. */
export function summaryLine(totals: DriverSummary['totals']): string {
  const parts: string[] = [];
  if (totals.trips) {
    parts.push(`${totals.trips} ${totals.trips === 1 ? 'viaje' : 'viajes'}`);
    parts.push(`${totals.passengers} ${totals.passengers === 1 ? 'pasajero' : 'pasajeros'}`);
  }
  if (totals.rides) {
    const fares = totals.ridesFares
      .map((f) => formatPaymentAmount(f.amount, f.currency as Currency))
      .join(' + ');
    parts.push(
      `${totals.rides} ${totals.rides === 1 ? 'carrera' : 'carreras'}${fares ? `: ${fares}` : ''}`,
    );
  }
  return parts.join(' · ') || 'Sin viajes ni carreras en estos días.';
}
