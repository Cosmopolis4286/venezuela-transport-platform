import { CONNECTION_MARGIN_MINUTES, JOURNEY_MAX_WAIT_MINUTES } from '@vtp/shared-types';

const MINUTE_MS = 60_000;

/** When a leg is expected to arrive, counting the delay its company announced (ADR-201). */
export function expectedArrival(arrivesAt: Date, delayMinutes: number | null): Date {
  return new Date(arrivesAt.getTime() + (delayMinutes ?? 0) * MINUTE_MS);
}

/**
 * The passenger may miss the next leg: the first one is expected to arrive less than
 * `CONNECTION_MARGIN_MINUTES` before the next one leaves (or after it), both counting the delays.
 */
export function connectionAtRisk(
  firstArrival: Date,
  firstDelay: number | null,
  nextDeparts: Date,
  nextDelay: number | null,
): boolean {
  const arrives = expectedArrival(firstArrival, firstDelay).getTime();
  const leaves = expectedArrival(nextDeparts, nextDelay).getTime();
  return arrives + CONNECTION_MARGIN_MINUTES * MINUTE_MS > leaves;
}

/** Whether two bookings can be two legs of one journey: the second leaves soon after the first arrives. */
export function isConnectionGap(firstArrives: Date, nextDeparts: Date): boolean {
  const gap = nextDeparts.getTime() - firstArrives.getTime();
  return gap >= 0 && gap <= JOURNEY_MAX_WAIT_MINUTES * MINUTE_MS;
}

/** The booking that arrives last before `nextDeparts` and still connects to it, if any. */
export function pickPrevious<T extends { arrivesAt: Date }>(
  candidates: readonly T[],
  nextDeparts: Date,
): T | null {
  return (
    candidates
      .filter((c) => isConnectionGap(c.arrivesAt, nextDeparts))
      .sort((a, b) => b.arrivesAt.getTime() - a.arrivesAt.getTime())[0] ?? null
  );
}
