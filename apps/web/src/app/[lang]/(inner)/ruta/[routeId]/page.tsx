import { localTime, type RouteLive } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { ApiError, apiFetch } from '@/lib/server/api';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.liveMap.title };
}

/**
 * `/es/ruta/<id>`: the cars of a route on the way and their free seats (ADR-062). Public, no
 * account; it shows each car in a maps app and refreshes itself.
 */
export default function RouteLivePage({ params }: PageProps<'/[lang]/ruta/[routeId]'>) {
  return (
    <section className="flex w-full max-w-xl flex-col gap-6">
      <Suspense fallback={<p className="text-muted-foreground">…</p>}>
        <RouteLiveCars params={params} />
      </Suspense>
    </section>
  );
}

async function RouteLiveCars({ params }: { params: Promise<{ lang: string; routeId: string }> }) {
  const { routeId } = await params;
  const { t } = await getMessages();
  let live: RouteLive;
  try {
    live = await apiFetch<RouteLive>(`/routes/${encodeURIComponent(routeId)}/live`, {
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return <p className="text-lg">{t.liveMap.notFound}</p>;
    }
    throw error;
  }
  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{live.routeName}</h1>
        <p className="text-muted-foreground">{t.liveMap.title}</p>
      </div>
      {live.visibility === 'off' ? <p>{t.liveMap.off}</p> : null}
      {live.visibility === 'ticket_holders' ? <p>{t.liveMap.onlyTicketHolders}</p> : null}
      {live.visibility === 'public' && live.vehicles.length === 0 ? <p>{t.liveMap.none}</p> : null}
      <ul className="flex flex-col gap-3">
        {live.vehicles.map((vehicle) => (
          <li key={vehicle.tripId}>
            <Card>
              <CardContent className="flex flex-col gap-4 p-6">
                <p className="font-medium">
                  {localTime(vehicle.departsAt)} ·{' '}
                  {vehicle.seatsAvailable > 0
                    ? t.liveMap.seatsFree(vehicle.seatsAvailable)
                    : t.liveMap.full}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${vehicle.position.latitude},${vehicle.position.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm underline"
                >
                  {t.liveMap.viewOnMap}
                </a>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
