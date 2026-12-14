import { localeSegment } from '@vtp/shared-types';
import { MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getCatalogDestinations } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.destinations.title };
}

/** `/es/destinos`: cities with a terminal; each opens the search with that city as destination. */
export default function DestinationsPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Destinations />
    </Suspense>
  );
}

async function Destinations() {
  const { t, locale } = await getMessages();
  const c = t.catalog;
  const destinations = await getCatalogDestinations();
  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.destinations.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.destinations.intro}</p>
      </header>
      {destinations.length === 0 ? (
        <p className="text-muted-foreground">{c.destinations.empty}</p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {destinations.map((destination) => (
          <li key={destination.city}>
            <Link href={`/${localeSegment(locale)}/buscar?to=${destination.stopId}`}>
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardContent className="flex flex-col gap-1 p-4">
                  <p className="flex items-center gap-2 font-semibold">
                    <MapPin className="h-4 w-4 text-primary" />
                    {destination.city}
                  </p>
                  <p className="text-sm text-muted-foreground">{destination.state}</p>
                  <p className="text-xs text-muted-foreground">
                    {destination.terminals} {c.destinations.terminals} · {destination.routesIn}{' '}
                    {c.destinations.routesIn}
                  </p>
                </CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
