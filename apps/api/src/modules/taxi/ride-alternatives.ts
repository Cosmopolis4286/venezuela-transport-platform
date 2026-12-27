import type { Departure, RideAlternative } from '@vtp/shared-types';

/** How many departures a passenger without a driver is shown. */
export const MAX_ALTERNATIVES = 3;

/**
 * The departures worth offering instead of a taxi: still to leave, not suspended, not cancelled
 * by the carrier and with a seat free, soonest first.
 */
export function pickAlternatives(
  departures: Departure[],
  now: Date,
  max = MAX_ALTERNATIVES,
): RideAlternative[] {
  return departures
    .filter(
      (d) =>
        new Date(d.departsAt).getTime() > now.getTime() &&
        d.serviceNotice === null &&
        d.operationalStatus !== 'vehicle_unavailable' &&
        d.seatsAvailable > 0,
    )
    .sort((a, b) => new Date(a.departsAt).getTime() - new Date(b.departsAt).getTime())
    .slice(0, max)
    .map((d) => ({
      scheduleId: d.scheduleId,
      serviceDate: d.serviceDate,
      mode: d.mode,
      operatorName: d.operator.tradeName ?? d.operator.legalName,
      departsAt: d.departsAt,
      fare: d.fare ? { amount: d.fare.amount, currency: d.fare.currency } : null,
      seatsAvailable: d.seatsAvailable,
    }));
}
