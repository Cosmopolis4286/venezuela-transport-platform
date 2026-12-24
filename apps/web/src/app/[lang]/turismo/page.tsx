import {
  TOURISM_KINDS,
  filterTourism,
  formatMoney,
  localeSegment,
  pickTourismImage,
  tourismCities,
  tourismText,
  type TourismKind,
} from '@vtp/shared-types';
import { Clock, MapPin, Palmtree } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { photoSrc } from '@/lib/tourism-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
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
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
  const kind = kindParam(query.kind);
  const maxPrice = Number(one(query.maxPrice).replace(',', '.'));
  const filters = {
    kind,
    city: one(query.city) || undefined,
    q: one(query.q) || undefined,
    maxPrice: maxPrice > 0 ? maxPrice : undefined,
  };
  const [all, site] = await Promise.all([getTourism(), getSite()]);
  const items = filterTourism(all, filters, locale);
  const cities = tourismCities(all);
  const filtered = Boolean(filters.city || filters.q || filters.maxPrice);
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
        <form
          method="get"
          className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"
        >
          {kind ? <input type="hidden" name="kind" value={kind} /> : null}
          <label className="flex flex-col gap-1 text-sm">
            {c.filters.search}
            <Input
              name="q"
              defaultValue={filters.q ?? ''}
              placeholder={c.filters.searchPlaceholder}
              maxLength={80}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {c.filters.city}
            <Select name="city" defaultValue={filters.city ?? ''}>
              <option value="">{c.filters.allCities}</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {c.filters.maxPrice}
            <Input
              name="maxPrice"
              inputMode="decimal"
              defaultValue={filters.maxPrice ?? ''}
              placeholder="100"
              maxLength={8}
            />
          </label>
          <div className="flex items-end gap-2">
            <Button type="submit">{c.filters.apply}</Button>
            {filtered ? (
              <Button variant="ghost" asChild>
                <Link href={kind ? `/${segment}/turismo?kind=${kind}` : `/${segment}/turismo`}>
                  {c.filters.clear}
                </Link>
              </Button>
            ) : null}
          </div>
        </form>
        {items.length === 0 ? (
          <p className="text-muted-foreground">{filtered ? c.filters.noResults : c.empty}</p>
        ) : null}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const text = tourismText(item, locale);
            const cover = pickTourismImage(item.content, locale);
            return (
              <li key={item.id}>
                <Link href={`/${segment}/turismo/${item.slug}`}>
                  <Card className="h-full transition-colors hover:bg-muted/50">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- photo addresses come from the admin
                      <img
                        src={photoSrc(cover)}
                        alt={text.title}
                        loading="lazy"
                        className="h-40 w-full rounded-t-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center rounded-t-xl bg-gradient-to-br from-teal-700 to-navy text-white/80">
                        <Palmtree className="h-10 w-10" />
                      </div>
                    )}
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
