import { formatMoney, localeSegment, type Currency } from '@vtp/shared-types';
import { ArrowRight, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import { durationText } from '@/lib/routes-list';
import { getTerminalDetail } from '@/lib/server/site';
import { mapLink } from '@/lib/terminals-list';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/terminales/[stopId]'>): Promise<Metadata> {
  const { stopId } = await params;
  const terminal = await getTerminalDetail(stopId);
  return { title: `${terminal.name} · ${terminal.city}` };
}

/** `/es/terminales/<id>`: one terminal, where it is, who stops there and its routes (ADR-263). */
export default function TerminalPage({ params }: PageProps<'/[lang]/terminales/[stopId]'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Terminal params={params} />
    </Suspense>
  );
}

async function Terminal({ params }: { params: Promise<{ stopId: string }> }) {
  const { stopId } = await params;
  const { t, locale } = await getMessages();
  const c = t.catalog.terminals;
  const r = t.catalog.routes;
  const terminal = await getTerminalDetail(stopId);
  const segment = localeSegment(locale);
  const map = mapLink(terminal);
  const money = (fare: { amount: string; currency: string }) =>
    formatMoney(fare.amount, fare.currency as Currency, locale);
  const companies = [
    ...new Map(terminal.routeList.map((route) => [route.organizationId, route.organizationName])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link
        href={`/${segment}/terminales`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← {c.back}
      </Link>
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{terminal.name}</h1>
        <p className="mt-1 text-muted-foreground">
          {c.kinds[terminal.kind as keyof typeof c.kinds] ??
            c.terminalOf.replace('{city}', terminal.city)}
          {' · '}
          {terminal.city}, {terminal.state}
        </p>
        <p className="mt-2 flex items-start gap-2 text-sm">
          <MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            {terminal.address ?? <span className="text-muted-foreground">{c.noAddress}</span>}
            {map ? (
              <>
                {' · '}
                <a
                  href={map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {c.openMap}
                </a>
              </>
            ) : null}
          </span>
        </p>
      </header>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={`/${segment}/buscar?from=${terminal.id}`}>{c.seeTrips}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/${segment}/buscar?to=${terminal.id}`}>{c.arriveHere}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/${segment}/destinos/${terminal.cityStopId}`}>
            {fill(c.cityPage, { city: terminal.city })}
          </Link>
        </Button>
      </div>

      {companies.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{c.companiesHere}</h2>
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

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{c.routesHere}</h2>
        {terminal.routeList.length === 0 ? (
          <p className="text-sm text-muted-foreground">{c.noRoutes}</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {terminal.routeList.map((route) => (
            <li key={route.id}>
              <Link href={`/${segment}/rutas/${route.id}`}>
                <Card className="transition-colors hover:bg-muted/50">
                  <CardContent className="flex flex-col gap-1 p-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {route.originCity}
                      <ArrowRight aria-hidden className="h-4 w-4 text-muted-foreground" />
                      {route.destinationCity}
                      <span className="font-normal text-muted-foreground">
                        · {route.organizationName}
                      </span>
                      {route.fare ? (
                        <span className="ml-auto font-semibold">{money(route.fare)}</span>
                      ) : null}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                      {route.durationMinutes ? (
                        <span>{durationText(route.durationMinutes, r.hours, r.minutes)}</span>
                      ) : null}
                      {route.firstTime && route.lastTime ? (
                        <span>
                          {route.firstTime === route.lastTime
                            ? route.firstTime
                            : fill(r.between, { first: route.firstTime, last: route.lastTime })}
                        </span>
                      ) : null}
                      <ReliabilityBadge reliability={route.reliability} t={t.catalog.reliability} />
                    </p>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {terminal.sameCity.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{fill(c.sameCity, { city: terminal.city })}</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {terminal.sameCity.map((other) => (
              <li key={other.id}>
                <Link
                  className="text-primary hover:underline"
                  href={`/${segment}/terminales/${other.id}`}
                >
                  {other.name}
                </Link>
                {other.address ? (
                  <span className="text-muted-foreground"> · {other.address}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
