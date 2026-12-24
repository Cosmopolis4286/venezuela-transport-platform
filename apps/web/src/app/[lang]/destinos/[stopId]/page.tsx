import { formatMoney, localeSegment, type Currency } from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import { cityPhoto } from '@/lib/city-photos';
import { durationText } from '@/lib/routes-list';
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
  const r = t.catalog.routes;
  const money = (fare: { amount: string; currency: string }) =>
    formatMoney(fare.amount, fare.currency as Currency, locale);
  const companies = [
    ...new Map(
      [...destination.arriving, ...destination.departing].map((route) => [
        route.organizationId,
        route.organizationName,
      ]),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const lists = [
    [d.arriving, destination.arriving],
    [d.departing, destination.departing],
  ] as const;
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/destinos`} className="text-sm text-muted-foreground hover:underline">
        ← {t.catalog.destinations.title}
      </Link>
      <header className="relative overflow-hidden rounded-2xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host */}
        <img
          src={cityPhoto(destination.city, text?.image)}
          alt=""
          className="aspect-[16/7] w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
        <div className="absolute bottom-4 left-5 right-5 text-white">
          <h1 className="text-3xl font-bold tracking-tight">{destination.city}</h1>
          <p className="mt-1 opacity-90">{text?.summary || destination.state}</p>
        </div>
      </header>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={`/${segment}/buscar?to=${stopId}`}>
            {fill(t.catalog.destinations.toHere, { city: destination.city })}
          </Link>
        </Button>
        {destination.departing.length > 0 ? (
          <Button asChild variant="outline">
            <Link href={`/${segment}/buscar?from=${stopId}`}>
              {fill(t.catalog.destinations.fromHere, { city: destination.city })}
            </Link>
          </Button>
        ) : null}
      </div>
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
              <Link
                href={`/${segment}/terminales/${terminal.id}`}
                className="text-primary hover:underline"
              >
                {terminal.name}
              </Link>
              {terminal.address ? (
                <span className="text-muted-foreground"> · {terminal.address}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      {companies.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{t.catalog.destinations.companiesHere}</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {companies.map(([id, name]) => (
              <li key={id}>
                <Link
                  href={`/${segment}/empresas/${id}`}
                  className="rounded-full border px-3 py-1 hover:bg-muted/50"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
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
                      <span className="ml-auto flex items-center gap-3 font-normal text-muted-foreground">
                        {route.durationMinutes ? (
                          <span>{durationText(route.durationMinutes, r.hours, r.minutes)}</span>
                        ) : null}
                        {route.fare ? (
                          <span className="font-semibold text-foreground">{money(route.fare)}</span>
                        ) : null}
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
