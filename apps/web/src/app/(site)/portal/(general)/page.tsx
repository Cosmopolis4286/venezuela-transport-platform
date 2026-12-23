import { Suspense } from 'react';
import { DriverHome } from '@/components/portal/driver-home';
import { OperatorHome } from '@/components/portal/operator-home';
import { PassengerHome } from '@/components/portal/passenger-home';
import { portalKind } from '@/lib/server/portal-access';
import { getCurrentUser } from '@/lib/server/session';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function PortalHomePage({ searchParams }: PageProps<'/portal'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}

/** Operators see their organizations; everyone else gets their own panel. */
async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const kind = await portalKind();
  if (kind === 'driver') return <DriverHome user={user} />;
  if (kind === 'passenger') return <PassengerHome user={user} />;
  const q = (await searchParams).q;
  return <OperatorHome user={user} query={typeof q === 'string' ? q : ''} />;
}
