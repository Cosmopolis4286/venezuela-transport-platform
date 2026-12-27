import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TaxiRideView } from '@/components/portal/taxi-ride-view';
import { LoadingBlock } from '@/components/ui/loading-block';
import { getMessages } from '@/i18n/locale';

export const metadata: Metadata = { title: 'Mi taxi', robots: { index: false } };

/**
 * `/es/taxi/viaje/<id>`: where a visitor with no account follows the ride they asked for (the
 * guest session of ADR-034 is in the browser's cookies). The same view as the portal's, in
 * Spanish; the API answers 404 to anyone but the one who asked.
 */
export default function GuestRidePage({
  params,
  searchParams,
}: PageProps<'/[lang]/taxi/viaje/[id]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <GuestRide params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function GuestRide({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, { locale }] = await Promise.all([params, getMessages()]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <TaxiRideView
        rideId={id}
        justAsked={(await searchParams).new === '1'}
        back={{ href: `/${localeSegment(locale)}/taxi`, label: 'Moto y taxi' }}
      />
    </div>
  );
}
