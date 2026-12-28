import type { InboxNotice, NotificationKind } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { noticeHref } from './notice-links';

const notice = (kind: NotificationKind, key: string | null, id = 'abc-123'): InboxNotice => ({
  id: 'n1',
  kind,
  reference: key ? { key, id } : null,
  createdAt: '2026-12-23T12:00:00-04:00',
  read: false,
  count: 1,
  ids: ['n1'],
});

describe('noticeHref', () => {
  it('opens the booking, trip pack and ride the notice is about', () => {
    expect(noticeHref(notice('payment_confirmed', 'bookingId'))).toBe('/portal/bookings/abc-123');
    expect(noticeHref(notice('trip_pack_activated', 'tripPackId'))).toBe(
      '/portal/trip-packs/abc-123',
    );
    expect(noticeHref(notice('taxi_expired', 'rideId'))).toBe('/portal/taxi/abc-123');
  });

  it('does not send a driver or a line to the passenger page of a ride', () => {
    expect(noticeHref(notice('taxi_requested', 'rideId'))).toBeNull();
    expect(noticeHref(notice('taxi_cancelled', 'rideId'))).toBeNull();
  });

  it('opens the screen that attends an emergency alert, a reconciliation or a money setting', () => {
    expect(noticeHref(notice('safety_alert', 'rideId'))).toBe('/admin/safety');
    expect(noticeHref(notice('safety_alert', 'screen', 'reconciliation'))).toBe(
      '/admin/settlements',
    );
    expect(noticeHref(notice('safety_alert', 'screen', 'admin-payments'))).toBe('/admin/payments');
    expect(noticeHref(notice('support_request_received', 'screen', 'admin-support'))).toBe(
      '/admin/support',
    );
    expect(noticeHref(notice('safety_alert', 'orgPaymentsId', 'org-1'))).toBe(
      '/portal/organizations/org-1/payments',
    );
    expect(noticeHref(notice('safety_alert', 'screen', '../evil'))).toBeNull();
    expect(noticeHref(notice('safety_alert', 'screen', 'toString'))).toBeNull();
  });

  it('has no destination without a reference or for a key it does not know', () => {
    expect(noticeHref(notice('taxi_expired', null))).toBeNull();
    expect(noticeHref(notice('taxi_expired', 'somethingNew'))).toBeNull();
  });

  it('escapes the id', () => {
    expect(noticeHref(notice('taxi_expired', 'rideId', '../x'))).toBe('/portal/taxi/..%2Fx');
  });
});
