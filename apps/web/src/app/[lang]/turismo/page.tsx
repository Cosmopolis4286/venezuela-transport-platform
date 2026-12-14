import {
  TOURISM_KINDS,
  formatMoney,
  localeSegment,
  tourismText,
  type TourismKind,
} from '@vtp/shared-types';
import { Clock, MapPin, Palmtree } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getSite, getTourism } from '@/lib/server/site';
import { siteText } from '@/lib/site-content';
import { cn } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.tourism.title };
}

const kindParam = (value: string | string[] | undefined): TourismKind | undefined =>
  typeof value === 'string' && (TOURISM_KINDS as readonly string[]).includes(value)
    ? (value as TourismKind)
    : undefined;

/** `/es/turismo`: packages, experiences and places the platform publishes; filter by `?kind=`. */
export default function TourismPage({ searchParams }: PageProps<'/[lang]/turismo'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Tourism searchParams={searchParams} />
    </Suspense>
  );
}

async function Tourism({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const c = t.catalog.tourism;
  const kind = kindParam((await searchParams).kind);
  const [items, site] = await Promise.all([getTourism(kind), getSite()]);
  const page = site.modules.find((module) => module.key === 'tourism');
  const segment = localeSegment(locale);
  return (
    <>
      <section className="bg-navy text-white">
        <div className="container py-14 text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {siteText(page, locale, 'title', c.title)}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-white/80">
            {siteText(page, locale, 'intro', c.intro)}
          </p>
        </div>
      </section>
      <div className="container flex flex-col gap-6 py-8">
        <nav className="flex flex-wrap gap-2" aria-label={c.title}>
          {[undefined, ...TOURISM_KINDS].map((value) => (
            <Link
              key={value ?? 'all'}
              href={value ? `/${segment}/turismo?kind=${value}` : `/${segment}/turismo`}
              className={cn(
                'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                value === kind
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {c.kinds[value ?? 'all']}
            </Link>
          ))}
        </nav>
        {items.length === 0 ? <p className="text-muted-foreground">{c.empty}</p> : null}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const text = tourismText(item, locale);
            return (
              <li key={item.id}>
                <Link href={`/${segment}/turismo/${item.slug}`}>
                  <Card className="h-full transition-colors hover:bg-muted/50">
                    <div className="flex h-28 items-center justify-center rounded-t-xl bg-gradient-to-br from-teal-700 to-navy text-white/80">
                      <Palmtree className="h-10 w-10" />
                    </div>
                    <CardContent className="flex flex-col gap-2 p-4">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{c.kindOne[item.kind]}</Badge>
                        {item.featured ? <Badge>{c.featured}</Badge> : null}
                      </div>
                      <h2 className="font-semibold">{text.title}</h2>
                      <p className="text-sm text-muted-foreground">{text.summary}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {item.city}, {item.state}
                        </span>
                        {item.durationLabel ? (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {item.durationLabel}
                          </span>
                        ) : null}
                      </p>
                      {item.priceFrom ? (
                        <p className="text-sm font-semibold">
                          {c.from} {formatMoney(item.priceFrom, 'USD', locale)}{' '}
                          <span className="font-normal text-muted-foreground">{c.perPerson}</span>
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
