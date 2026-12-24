import { TOURISM_BOOKING_STATUS_LABELS, formatMoney, type TourismBooking } from '@vtp/shared-types';
import { Palmtree } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiRequest } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Mis reservas de turismo' };

/** `/portal/tourism`: the traveler's tourism bookings (ADR-262). */
export default function MyTourismBookingsPage() {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Mis reservas de turismo</PageTitle>
        <Button asChild variant="outline">
          <Link href="/es/turismo">
            <Palmtree className="h-4 w-4" aria-hidden />
            Ver ofertas
          </Link>
        </Button>
      </div>
      <Suspense fallback={<LoadingBlock />}>
        <Bookings />
      </Suspense>
    </>
  );
}

async function Bookings() {
  const bookings = await apiRequest<TourismBooking[]>('/me/tourism-bookings');
  if (bookings.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        Todavía no tienes reservas de turismo. Elige una salida en la página de turismo.
      </p>
    );
  }
  return (
    <ul className="flex max-w-3xl flex-col gap-3">
      {bookings.map((booking) => (
        <li key={booking.id}>
          <Link href={`/portal/tourism/${booking.id}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">{booking.offer.title}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(booking.departure.startsAt)} · {booking.seats}{' '}
                    {booking.seats === 1 ? 'cupo' : 'cupos'} · {booking.code}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold">
                    {formatMoney(booking.total, booking.currency)}
                  </span>
                  <Badge variant={booking.status === 'confirmed' ? 'default' : 'secondary'}>
                    {TOURISM_BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}
