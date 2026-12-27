import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CarTaxiFront } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';
import { getActiveZones } from '@/lib/server/network';
import { getSite, getTaxiTerminals } from '@/lib/server/site';
import { sitePairs, siteText } from '@/lib/site-content';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.taxi.title };
}

/**
 * `/es/taxi`: how to ask for a taxi or motorcycle, the terminals that have lines and how many
 * drivers are visible near each (ADR-063 limits). The request itself is made in the app.
 */
export default function TaxiPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Taxi />
    </Suspense>
  );
}

async function Taxi() {
  const { t, locale } = await getMessages();
  const c = t.catalog.taxi;
  const [site, terminals, zones] = await Promise.all([
    getSite(),
    getTaxiTerminals(),
    getActiveZones(),
  ]);
  const page = site.modules.find((module) => module.key === 'taxi');
  return (
    <section className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          {siteText(page, locale, 'title', c.title)}
        </h1>
        <p className="mt-1 text-muted-foreground">{siteText(page, locale, 'intro', c.intro)}</p>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild size="lg">
          <Link href="/portal/taxi">
            <CarTaxiFront aria-hidden /> {c.requestNow}
          </Link>
        </Button>
        {zones.length > 0 ? (
          <Button asChild size="lg">
            <Link href={`/${localeSegment(locale)}/taxi/pedir`}>
              <CarTaxiFront aria-hidden /> {c.requestStretch}
            </Link>
          </Button>
        ) : null}
        <Button asChild size="lg" variant="outline">
          <Link href={`/${localeSegment(locale)}/app`}>{siteText(page, locale, 'cta', c.cta)}</Link>
        </Button>
        <p className="basis-full text-sm text-muted-foreground">{c.webNote}</p>
      </div>
      <ol className="grid gap-6 sm:grid-cols-3">
        {sitePairs(page, locale, 'steps', c.steps).map(([title, description], i) => (
          <li key={title}>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">
              {i + 1}
            </div>
            <h2 className="mt-3 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </li>
        ))}
      </ol>
      {terminals.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">{c.terminalsTitle}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {terminals.map(({ terminal, availability }) => (
              <li key={terminal.id} className="rounded-lg border p-3 text-sm">
                <p className="font-medium">{terminal.name}</p>
                <p className="text-muted-foreground">
                  {terminal.city} · {terminal.lines} {c.lines}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {availability && !availability.hidden && availability.count > 0
                    ? `${availability.count} ${c.available}`
                    : c.none}
                </p>
                <Link
                  href={`/portal/taxi?terminal=${terminal.id}`}
                  className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
                >
                  {c.requestHere}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-3">
        {c.guarantees.map(([title, text]) => (
          <li key={title} className="rounded-lg border bg-card p-4">
            <p className="font-medium">{title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
