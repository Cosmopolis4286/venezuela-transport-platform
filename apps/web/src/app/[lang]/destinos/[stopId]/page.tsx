import { localeSegment } from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getDestinationDetail } from '@/lib/server/site';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/destinos/[stopId]'>): Promise<Metadata> {
  const { stopId } = await params;
  const destination = await getDestinationDetail(stopId);
  return { title: destination.city };
}

/** `/es/destinos/<terminal id>`: a city with the text the platform wrote, its terminals and routes. */
export default function DestinationPage({ params }: PageProps<'/[lang]/destinos/[stopId]'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Destination params={params} />
    </Suspense>
  );
}

async function Destination({ params }: { params: Promise<{ stopId: string }> }) {
  const { stopId } = await params;
  const { t, locale } = await getMessages();
  const d = t.catalog.detail;
  const destination = await getDestinationDetail(stopId);
  const segment = localeSegment(locale);
  const text = destination.content[locale] ?? destination.content.es;
  const lists = [
    [d.arriving, destination.arriving],
    [d.departing, destination.departing],
  ] as const;
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/destinos`} className="text-sm text-muted-foreground hover:underline">
        ← {t.catalog.destinations.title}
      </Link>
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{destination.city}</h1>
        <p className="mt-1 text-muted-foreground">{text?.summary || destination.state}</p>
      </header>
      {text?.body ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{d.about}</h2>
          <p className="whitespace-pre-line text-muted-foreground">{text.body}</p>
        </section>
      ) : null}
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{d.terminals}</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {destination.terminals.map((terminal) => (
            <li key={terminal.id}>
              {terminal.name}
              {terminal.address ? (
                <span className="text-muted-foreground"> · {terminal.address}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      {lists.map(([title, routes]) => (
        <section key={title} className="flex flex-col gap-2">
          <h2 className="font-semibold">{title}</h2>
          {routes.length === 0 ? <p className="text-sm text-muted-foreground">{d.none}</p> : null}
          <ul className="flex flex-col gap-2">
            {routes.map((route) => (
              <li key={route.id}>
                <Link href={`/${segment}/rutas/${route.id}`}>
                  <Card className="transition-colors hover:bg-muted/50">
                    <CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm font-medium">
                      {route.originCity} <ArrowRight className="h-4 w-4 text-muted-foreground" />{' '}
                      {route.destinationCity}
                      <span className="font-normal text-muted-foreground">
                        · {route.organizationName}
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div>
        <Button asChild>
          <Link href={`/${segment}/buscar?to=${stopId}`}>{t.catalog.seeTrips}</Link>
        </Button>
      </div>
    </div>
  );
}
