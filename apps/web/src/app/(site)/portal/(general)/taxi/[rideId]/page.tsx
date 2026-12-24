import { TAXI_RIDE_STATUS_LABELS, formatMoney, localTime, longDate } from '@vtp/shared-types';
import type { TaxiRide } from '@vtp/shared-types';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ApiError, apiRequest } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Mi taxi' };

/** What the passenger should do next, by how the ride ended (or where it is). */
const NEXT: Record<TaxiRide['status'], string | null> = {
  requested: 'Estamos buscando un conductor cerca de ti. Esta página se actualiza al recargarla.',
  accepted: 'Un conductor aceptó tu viaje y va hacia ti. Dile el código si te lo pide.',
  in_progress: 'Tu viaje está en curso.',
  completed: 'Viaje terminado. Gracias por viajar con VTP.',
  cancelled: 'Este viaje se canceló.',
  expired: 'Nadie aceptó tu taxi a tiempo. Puedes pedir otro: a veces es cuestión de unos minutos.',
};

/**
 * `/portal/taxi/<id>`: where a taxi notice from the bell leads. Read only: asking, cancelling and
 * following the driver on the map stay in the passenger app (the notice says so).
 */
export default function PortalTaxiRidePage({ params }: PageProps<'/portal/taxi/[rideId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Ride params={params} />
    </Suspense>
  );
}

async function Ride({ params }: { params: Promise<{ rideId: string }> }) {
  const { rideId } = await params;
  let ride: TaxiRide;
  try {
    ride = await apiRequest<TaxiRide>(`/me/taxi-rides/${encodeURIComponent(rideId)}`);
  } catch (error) {
    // Not theirs, gone or a malformed id: the API answers 404 / 400 and the page says the same.
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
  const where = ride.terminal?.name ?? ride.from?.name ?? ride.address;
  const to = ride.to?.name ?? null;
  const when = ride.scheduledFor
    ? `${longDate(ride.scheduledFor, 'es')}, ${localTime(ride.scheduledFor)}`
    : null;
  const driver = ride.driver
    ? [ride.driver.firstName, ride.driver.lastName].filter(Boolean).join(' ')
    : null;
  const next = NEXT[ride.status];
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/portal"
        className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Volver al portal
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle>Mi taxi</PageTitle>
        <Badge>{TAXI_RIDE_STATUS_LABELS[ride.status]}</Badge>
      </div>
      {next ? (
        <Alert variant={ride.status === 'expired' ? 'destructive' : 'default'}>{next}</Alert>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>{to ? `${where} → ${to}` : where}</CardTitle>
          {to ? <CardDescription>{ride.address}</CardDescription> : null}
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {when ? <Item label="Para">{when}</Item> : null}
            <Item label="Pasajeros">{String(ride.passengers)}</Item>
            {ride.fare ? (
              <Item label="Tarifa">{formatMoney(ride.fare.amount, ride.fare.currency)}</Item>
            ) : null}
            {ride.organization ? (
              <Item label="Línea">
                {ride.organization.tradeName ?? ride.organization.legalName}
              </Item>
            ) : null}
            {driver ? <Item label="Conductor">{driver}</Item> : null}
            {ride.pickupCode && (ride.status === 'accepted' || ride.status === 'in_progress') ? (
              <Item label="Código de recogida">{ride.pickupCode}</Item>
            ) : null}
          </dl>
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">
        Para pedir un taxi, cancelarlo o ver al conductor en el mapa usa la app de pasajeros.
      </p>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
