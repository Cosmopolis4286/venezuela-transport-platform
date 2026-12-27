import type { InboxNotice, NotificationKind } from '@vtp/shared-types';

/** Taxi notices written for the passenger of the ride (their `rideId` is theirs to open). */
const PASSENGER_RIDE_NOTICES: ReadonlySet<NotificationKind> = new Set([
  'taxi_accepted',
  'taxi_expired',
  'taxi_no_driver',
  'taxi_driver_announced',
  'taxi_picked_up',
  'taxi_completed',
  'taxi_no_show',
  'taxi_driver_released',
]);

/** Where a notice leads in the web panels; null when it has no page there (the app has it). */
export function noticeHref(notice: InboxNotice): string | null {
  const ref = notice.reference;
  if (!ref) return null;
  const id = encodeURIComponent(ref.id);
  switch (ref.key) {
    case 'bookingId':
      return `/portal/bookings/${ref.id}`;
    case 'tripId':
      return `/portal/driving/${ref.id}`;
    case 'organizationId':
      return `/portal/organizations/${ref.id}`;
    case 'invitationId':
      return '/portal';
    case 'tourismBookingId':
      return `/portal/tourism/${id}`;
    case 'helpEntryId':
      return '/portal/help#novedades';
    case 'supportTicketId':
      return `/portal/help/requests/${id}`;
    case 'tripPackId':
      return `/portal/trip-packs/${id}`;
    case 'rideId':
      // Only what the passenger of the ride is told; the driver's and the line's notices (a new
      // request, a cancelled ride) are worked on in the transport app.
      return PASSENGER_RIDE_NOTICES.has(notice.kind) ? `/portal/taxi/${id}` : null;
    default:
      return null;
  }
}
