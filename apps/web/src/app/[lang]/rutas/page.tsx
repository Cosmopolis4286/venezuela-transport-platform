import { localeSegment, todayInVenezuela } from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getCatalogRoutes } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.routes.title };
}

/** `/es/rutas`: the active bus routes, each with its company and a link to its departures. */
export default function RoutesPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Routes />
    </Suspense>
  );
}

async function Routes() {
  const { t, locale } = await getMessages();
  const c = t.catalog;
  const routes = await getCatalogRoutes();
  const today = todayInVenezuela();
  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.routes.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.routes.intro}</p>
      </header>
      {routes.length === 0 ? <p className="text-muted-foreground">{c.routes.empty}</p> : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {routes.map((route) => (
          <li key={route.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-2 p-4">
                <Link
                  href={`/${localeSegment(locale)}/rutas/${route.id}`}
                  className="flex items-center gap-2 font-semibold hover:underline"
                >
                  {route.originCity} <ArrowRight className="h-4 w-4 text-muted-foreground" />{' '}
                  {route.destinationCity}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {c.routes.by}:{' '}
                  <Link
                    href={`/${localeSegment(locale)}/empresas/${route.organizationId}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {route.organizationName}
                  </Link>{' '}
                  · {route.stops} {c.routes.stops}
                </p>
                <Link
                  className="mt-auto pt-2 text-sm font-medium text-primary hover:underline"
                  href={`/${localeSegment(locale)}/buscar?${new URLSearchParams({
                    from: route.originId,
                    to: route.destinationId,
                    date: today,
                  })}`}
                >
                  {c.seeTrips}
                </Link>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
