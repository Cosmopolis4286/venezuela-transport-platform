import type { Booking } from '@vtp/shared-types';
import { bookingCalendar } from '@/lib/trip-share';
import { ApiError, apiRequest } from '@/lib/server/api';

/** The trip as a calendar event (`.ics`) for the passenger who owns the booking. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  try {
    const booking = await apiRequest<Booking>(`/me/bookings/${encodeURIComponent(id)}`);
    if (booking.status !== 'confirmed' && booking.status !== 'held') {
      return new Response(null, { status: 404 });
    }
    return new Response(bookingCalendar(booking), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="viaje-${booking.code}.ics"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof ApiError ? error.status : 502 });
  }
}
