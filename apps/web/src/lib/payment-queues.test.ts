import type { PaymentReview, RefundDuePayment } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  minutesSince,
  oldestRefundMinutes,
  oldestReviewMinutes,
  soonestHoldMinutes,
  waitedLabel,
} from './payment-queues';

const now = Date.parse('2026-12-25T12:00:00Z');
const review = (reportedAt: string | null, hold?: { status: string; expiresAt: string }) =>
  ({
    payment: { reportedAt },
    booking: hold ? { status: hold.status, expiresAt: hold.expiresAt } : null,
  }) as unknown as PaymentReview;

describe('payment queues', () => {
  it('counts minutes, never negative, and tolerates no date', () => {
    expect(minutesSince('2026-12-25T11:30:00Z', now)).toBe(30);
    expect(minutesSince('2026-12-25T12:30:00Z', now)).toBe(0);
    expect(minutesSince(null, now)).toBeNull();
    expect(minutesSince('nonsense', now)).toBeNull();
  });

  it('words the wait in minutes, hours or days', () => {
    expect(waitedLabel(5)).toBe('5 min');
    expect(waitedLabel(180)).toBe('3 h');
    expect(waitedLabel(60 * 72)).toBe('3 días');
  });

  it('finds the payment and refund that wait longest', () => {
    expect(
      oldestReviewMinutes(
        [review('2026-12-25T11:50:00Z'), review('2026-12-25T09:00:00Z'), review(null)],
        now,
      ),
    ).toBe(180);
    expect(oldestReviewMinutes([], now)).toBeNull();
    expect(
      oldestRefundMinutes(
        [{ createdAt: '2026-12-24T12:00:00Z' } as unknown as RefundDuePayment],
        now,
      ),
    ).toBe(1440);
  });

  it('finds the soonest hold that is still held', () => {
    const q = [
      review('2026-12-25T11:00:00Z', { status: 'held', expiresAt: '2026-12-25T12:20:00Z' }),
      review('2026-12-25T11:00:00Z', { status: 'held', expiresAt: '2026-12-25T12:05:00Z' }),
      review('2026-12-25T11:00:00Z', { status: 'expired', expiresAt: '2026-12-25T11:00:00Z' }),
    ];
    expect(soonestHoldMinutes(q, now)).toBe(5);
    expect(soonestHoldMinutes([review(null)], now)).toBeNull();
  });
});
