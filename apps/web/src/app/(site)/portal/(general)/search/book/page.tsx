import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookTrip } from '@/components/checkout/book-trip';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Reservar' };

/**
 * `/portal/search/book?scheduleId=…&date=…&from=…&to=…`: the booking page inside the portal
 * (ADR-380), so choosing a departure from the portal's search never leaves the menu. It is the
 * public `/es/reservar` page (`BookTrip`), already signed in; paying and the tickets continue in
 * `/portal/bookings/<id>`. It sits under `/portal/search` so «Buscar viajes» stays highlighted.
 */
export default function PortalBookPage({ searchParams }: PageProps<'/portal/search/book'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <BookTrip searchParams={searchParams} locale="es" portal />
    </Suspense>
  );
}
