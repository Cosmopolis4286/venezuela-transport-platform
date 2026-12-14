import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';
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
  const [site, terminals] = await Promise.all([getSite(), getTaxiTerminals()]);
  const page = site.modules.find((module) => module.key === 'taxi');
  return (
    <section className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          {siteText(page, locale, 'title', c.title)}
        </h1>
        <p className="mt-1 text-muted-foreground">{siteText(page, locale, 'intro', c.intro)}</p>
      </header>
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
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div>
        <Button asChild>
          <Link href={`/${localeSegment(locale)}/app`}>{siteText(page, locale, 'cta', c.cta)}</Link>
        </Button>
      </div>
    </section>
  );
}
