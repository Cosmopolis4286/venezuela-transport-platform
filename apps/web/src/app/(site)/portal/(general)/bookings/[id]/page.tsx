import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingView } from '@/components/checkout/booking-view';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Mi reserva' };

/**
 * `/portal/bookings/<id>`: the booking page (pay, tickets, share, cancel) inside the passenger's
 * portal, so opening a trip never leaves it. Same view as the public `/es/reserva/<id>`.
 */
export default function PortalBookingPage({
  params,
  searchParams,
}: PageProps<'/portal/bookings/[id]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Booking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Booking({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  return (
    <BookingView id={id} query={await searchParams} locale="es" base={`/portal/bookings/${id}`} />
  );
}
