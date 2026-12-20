import { SHARED_MESSAGES, formatMoney, localTime, longDate, type Booking } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { statusVariant } from '@/lib/labels';
import { apiRequest } from '@/lib/server/api';

export const metadata = { title: 'Mis viajes' };

const STATUS = SHARED_MESSAGES.es.bookingStatus;

/**
 * `/portal/bookings`: the passenger's own trips on the web, no mobile app needed. Each one opens
 * the booking page (`/portal/bookings/<id>`) to pay, show the tickets, share them or cancel.
 */
export default function MyBookingsPage() {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Mis viajes</PageTitle>
        <Button asChild>
          <Link href="/es/buscar">Buscar viajes</Link>
        </Button>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
        <Bookings />
      </Suspense>
    </>
  );
}

const BADGE: Record<Booking['status'], 'success' | 'warning' | 'destructive' | 'secondary'> = {
  confirmed: 'success',
  held: 'warning',
  cancelled: 'secondary',
  expired: 'destructive',
};

const currentTime = () => Date.now();

async function Bookings() {
  const bookings = await apiRequest<Booking[]>('/me/bookings?limit=50');
  const now = currentTime();
  const upcoming = bookings
    .filter(
      (b) =>
        (b.status === 'confirmed' || b.status === 'held') && Date.parse(b.trip.departsAt) > now,
    )
    .sort((a, b) => Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt));
  const past = bookings.filter((b) => !upcoming.includes(b));
  if (bookings.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 p-6">
          <p className="text-muted-foreground">Todavía no tienes viajes. Busca el próximo.</p>
          <Button asChild>
            <Link href="/es/buscar">Buscar viajes</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  return (
    <>
      <List title="Próximos" bookings={upcoming} empty="No tienes viajes próximos." cancel />
      {past.length ? <List title="Anteriores" bookings={past} /> : null}
    </>
  );
}

function List({
  title,
  bookings,
  empty,
  cancel = false,
}: {
  title: string;
  bookings: Booking[];
  empty?: string;
  cancel?: boolean;
}) {
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {bookings.length === 0 && empty ? <p className="text-muted-foreground">{empty}</p> : null}
      {bookings.map((booking) => (
        <Card key={booking.id}>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium">
                {booking.from.name} → {booking.to.name}
              </p>
              <p className="text-sm text-muted-foreground">
                {longDate(booking.trip.departsAt, 'es')}, {localTime(booking.trip.departsAt)} ·{' '}
                {booking.operator.tradeName ?? booking.operator.legalName}
              </p>
              <p className="text-sm">
                <span className="font-mono font-semibold">{booking.code}</span> ·{' '}
                {booking.passengers.length === 1
                  ? '1 pasajero'
                  : `${booking.passengers.length} pasajeros`}{' '}
                · {formatMoney(booking.total.amount, booking.total.currency, 'es')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={BADGE[booking.status] ?? statusVariant(booking.status)}>
                {STATUS[booking.status]}
              </Badge>
              <Button asChild size="sm" variant={booking.status === 'held' ? 'default' : 'outline'}>
                <Link href={`/portal/bookings/${booking.id}`}>
                  {booking.status === 'held'
                    ? 'Pagar'
                    : booking.status === 'confirmed'
                      ? 'Ver boletos'
                      : 'Ver'}
                </Link>
              </Button>
              {cancel && !booking.trip.cancellation ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/portal/bookings/${booking.id}?cancelar=1`}>Cancelar</Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
