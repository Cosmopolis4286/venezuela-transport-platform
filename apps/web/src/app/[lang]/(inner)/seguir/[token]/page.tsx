import { EMERGENCY_PHONE, networkClock, type PublicFollow } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { PointMap } from '@/components/taxi/driver-map';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { ApiError, apiFetch } from '@/lib/server/api';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  // The link is private to whoever received it: keep it out of search engines.
  return { title: t.follow.title, robots: { index: false, follow: false } };
}

/**
 * `/es/seguir/<token>`: the link a passenger sends a relative so they can follow the trip without an
 * account. Read-only: route, times, unit, driver's first name and where the car is, until it arrives.
 */
export default function FollowPage({ params }: PageProps<'/[lang]/seguir/[token]'>) {
  return (
    <section className="flex w-full max-w-xl flex-col gap-6">
      <Suspense fallback={<p className="text-muted-foreground">…</p>}>
        <Followed params={params} />
      </Suspense>
    </section>
  );
}

async function Followed({ params }: { params: Promise<{ lang: string; token: string }> }) {
  const { token } = await params;
  const { t } = await getMessages();
  let trip: PublicFollow;
  try {
    trip = await apiFetch<PublicFollow>(`/follow/${encodeURIComponent(token)}`, { auth: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return <p className="text-lg">{t.follow.notFound}</p>;
    }
    throw error;
  }
  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {trip.from} → {trip.to}
        </h1>
        <div>
          <Badge variant={trip.status === 'sharing' ? 'success' : 'secondary'}>
            {t.follow.status[trip.status]}
          </Badge>
        </div>
        {trip.eta ? (
          <p className="text-lg">
            {t.follow.eta(networkClock(trip.eta.earliestAt), networkClock(trip.eta.latestAt))}
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">{t.follow.intro}</p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <dl className="grid gap-3 text-base sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted-foreground">{t.follow.line}</dt>
              <dd>{trip.line}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{t.follow.departs}</dt>
              <dd>{networkClock(trip.departsAt)}</dd>
            </div>
            {trip.vehicle ? (
              <div>
                <dt className="text-sm text-muted-foreground">{t.follow.plate}</dt>
                <dd className="text-2xl font-semibold tracking-wider">
                  {trip.vehicle.plate}
                  {trip.vehicle.label ? (
                    <span className="text-base font-normal"> · {trip.vehicle.label}</span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {trip.driverFirstName ? (
              <div>
                <dt className="text-sm text-muted-foreground">{t.follow.driver}</dt>
                <dd>{trip.driverFirstName}</dd>
              </div>
            ) : null}
          </dl>
          {trip.position ? (
            <PointMap
              latitude={trip.position.latitude}
              longitude={trip.position.longitude}
              title={t.follow.mapTitle}
              linkLabel={t.follow.map}
            />
          ) : null}
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">{t.follow.emergency(EMERGENCY_PHONE)}</p>
    </>
  );
}
