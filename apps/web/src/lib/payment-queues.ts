import type { PaymentReview, RefundDuePayment } from '@vtp/shared-types';

const MIN = 60_000;

/** Minutes since an ISO instant; null without one. Never negative. */
export function minutesSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.max(0, Math.floor((now - ms) / MIN));
}

/** «hace 5 min», «hace 3 h», «hace 2 días». */
export function waitedLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 48) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / 1440)} días`;
}

/** How long the payment that has waited longest for verification has been waiting. */
export function oldestReviewMinutes(queue: readonly PaymentReview[], now: number): number | null {
  const waits = queue
    .map((q) => minutesSince(q.payment.reportedAt, now))
    .filter((m): m is number => m !== null);
  return waits.length ? Math.max(...waits) : null;
}

/** How long the refund owed longest has been waiting. */
export function oldestRefundMinutes(
  refunds: readonly RefundDuePayment[],
  now: number,
): number | null {
  const waits = refunds
    .map((r) => minutesSince(r.createdAt, now))
    .filter((m): m is number => m !== null);
  return waits.length ? Math.max(...waits) : null;
}

/**
 * Minutes until the soonest seat hold that is still held and expires (0 if already past), among
 * the payments waiting for verification: after it the seats are released.
 */
export function soonestHoldMinutes(queue: readonly PaymentReview[], now: number): number | null {
  const left = queue
    .filter((q) => q.booking?.status === 'held' && q.booking.expiresAt)
    .map((q) => Math.max(0, Math.ceil((Date.parse(q.booking!.expiresAt!) - now) / MIN)));
  return left.length ? Math.min(...left) : null;
}
