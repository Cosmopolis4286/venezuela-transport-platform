import { formatMoney, localeSegment, type Currency } from '@vtp/shared-types';
import { Building2, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import { cityPhoto } from '@/lib/city-photos';
import {
  DESTINATION_SORTS,
  destinationStates,
  filterDestinations,
  parseDestinationFilters,
  sortDestinations,
} from '@/lib/destinations-list';
import { getCatalogDestinations } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.destinations.title, description: t.catalog.destinations.intro };
}

/**
 * `/es/destinos`: cities with a terminal, as photo cards with their routes, companies and lowest
 * fare. Search, state filter and order live in the address (ADR-261).
 */
export default function DestinationsPage({ searchParams }: PageProps<'/[lang]/destinos'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Destinations searchParams={searchParams} />
    </Suspense>
  );
}

async function Destinations({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const d = t.catalog.destinations;
  const segment = localeSegment(locale);
  const filters = parseDestinationFilters(await searchParams);
  const all = await getCatalogDestinations();
  const shown = sortDestinations(filterDestinations(all, filters), filters.sort);
  const filtered = Boolean(filters.q || filters.state || filters.sort !== 'name');

  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{d.title}</h1>
        <p className="mt-1 text-muted-foreground">{d.intro}</p>
      </header>
      {all.length === 0 ? <p className="text-muted-foreground">{d.empty}</p> : null}

      {all.length > 0 ? (
        <form
          method="get"
          action={`/${segment}/destinos`}
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <Field label={d.search} htmlFor="destinations-q">
            <Input
              id="destinations-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={d.searchPlaceholder}
              maxLength={80}
            />
          </Field>
          <Field label={d.state} htmlFor="destinations-state">
            <Select id="destinations-state" name="state" defaultValue={filters.state}>
              <option value="">{d.all}</option>
              {destinationStates(all).map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={d.sort} htmlFor="destinations-sort">
            <Select id="destinations-sort" name="sort" defaultValue={filters.sort}>
              {DESTINATION_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {d.sorts[sort]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit">{d.apply}</Button>
            {filtered ? (
              <Button asChild variant="ghost">
                <Link href={`/${segment}/destinos`}>{d.clear}</Link>
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {all.length > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {fill(d.count, { n: shown.length })}
        </p>
      ) : null}
      {all.length > 0 && shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
          {d.noMatch}
        </p>
      ) : null}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((destination) => (
          <li key={destination.city}>
            <Link
              href={`/${segment}/destinos/${destination.stopId}`}
              className="group block h-full"
            >
              <Card className="h-full overflow-hidden transition-shadow group-hover:shadow-md">
                <div className="relative aspect-[16/9] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host */}
                  <img
                    src={cityPhoto(destination.city, destination.image)}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                  <div className="absolute bottom-3 left-4 text-white">
                    <h2 className="flex items-center gap-1.5 text-lg font-semibold">
                      <MapPin aria-hidden className="h-4 w-4" />
                      {destination.city}
                    </h2>
                    <p className="text-xs opacity-85">{destination.state}</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 p-4 text-sm">
                  {(destination.summaries[locale] ?? destination.summaries.es) ? (
                    <p className="line-clamp-2 text-muted-foreground">
                      {destination.summaries[locale] ?? destination.summaries.es}
                    </p>
                  ) : null}
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                    <span>
                      {destination.routesIn} {d.routesIn}
                    </span>
                    {destination.routesOut > 0 ? (
                      <span>{fill(d.routesOut, { n: destination.routesOut })}</span>
                    ) : null}
                    {destination.companies > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <Building2 aria-hidden className="h-3.5 w-3.5" />
                        {destination.companies === 1
                          ? d.oneCompany
                          : fill(d.companiesCount, { n: destination.companies })}
                      </span>
                    ) : null}
                  </p>
                  {destination.cheapestFare ? (
                    <p className="font-semibold">
                      {fill(d.cheapestFrom, {
                        price: formatMoney(
                          destination.cheapestFare.amount,
                          destination.cheapestFare.currency as Currency,
                          locale,
                        ),
                      })}
                    </p>
                  ) : null}
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
