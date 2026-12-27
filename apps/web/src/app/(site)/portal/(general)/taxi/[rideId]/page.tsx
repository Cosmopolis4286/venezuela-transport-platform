import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TaxiRideView } from '@/components/portal/taxi-ride-view';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Mi taxi' };

/** `/portal/taxi/<id>` (ADR-241): follow the ride after asking for it; a taxi notice from the bell leads here. */
export default function PortalTaxiRidePage({
  params,
  searchParams,
}: PageProps<'/portal/taxi/[rideId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Ride params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Ride({
  params,
  searchParams,
}: {
  params: Promise<{ rideId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { rideId } = await params;
  return (
    <TaxiRideView
      rideId={rideId}
      justAsked={(await searchParams).new === '1'}
      back={{ href: '/portal/taxi', label: 'Pedir taxi o moto' }}
    />
  );
}
