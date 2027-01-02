import {
  DEFAULT_LOCALE,
  formatPaymentAmount,
  type Currency,
  type DriverSummary,
  type Locale,
} from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/** Bar heights (0 to `max` px) for values, tallest first at `max`; a non-zero value shows at least 4 px. */
export function barHeights(values: number[], max = 64): number[] {
  const top = Math.max(...values, 0);
  return values.map((v) => (v <= 0 || top <= 0 ? 0 : Math.max(4, Math.round((v / top) * max))));
}

/** "3 viajes · 12 pasajeros · 5 carreras: USD 12.50" — only what happened. */
export function summaryLine(
  totals: DriverSummary['totals'],
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = MESSAGES[locale].driverCards;
  const parts: string[] = [];
  if (totals.trips) {
    parts.push(t.trips(totals.trips));
    parts.push(t.passengers(totals.passengers));
  }
  if (totals.rides) {
    const fares = totals.ridesFares
      .map((f) => formatPaymentAmount(f.amount, f.currency as Currency, locale))
      .join(' + ');
    parts.push(t.rides(totals.rides, fares));
  }
  return parts.join(' · ') || t.noActivity;
}
