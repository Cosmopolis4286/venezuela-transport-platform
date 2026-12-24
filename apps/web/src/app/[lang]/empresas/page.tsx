import { formatMoney, localeSegment, type Currency } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import {
  COMPANY_SORTS,
  companyCities,
  filterCompanies,
  parseCompanyFilters,
  sortCompanies,
} from '@/lib/companies-list';
import { getCatalogCompanies } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.companies.title, description: t.catalog.companies.intro };
}

/**
 * `/es/empresas`: active bus companies with routes on sale, with their logo, stars, punctuality,
 * cities and lowest fare. Search, city filter and order live in the address (ADR-260).
 */
export default function CompaniesPage({ searchParams }: PageProps<'/[lang]/empresas'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Companies searchParams={searchParams} />
    </Suspense>
  );
}

async function Companies({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const c = t.catalog.companies;
  const segment = localeSegment(locale);
  const filters = parseCompanyFilters(await searchParams);
  const all = await getCatalogCompanies();
  const shown = sortCompanies(filterCompanies(all, filters), filters.sort);
  const filtered = Boolean(filters.q || filters.city || filters.sort !== 'name');
  const money = (fare: { amount: string; currency: string }) =>
    formatMoney(fare.amount, fare.currency as Currency, locale);

  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.intro}</p>
      </header>
      {all.length === 0 ? <p className="text-muted-foreground">{c.empty}</p> : null}

      {all.length > 0 ? (
        <form
          method="get"
          action={`/${segment}/empresas`}
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <Field label={c.search} htmlFor="companies-q">
            <Input
              id="companies-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={c.searchPlaceholder}
              maxLength={80}
            />
          </Field>
          <Field label={c.city} htmlFor="companies-city">
            <Select id="companies-city" name="city" defaultValue={filters.city}>
              <option value="">{c.all}</option>
              {companyCities(all).map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={c.sort} htmlFor="companies-sort">
            <Select id="companies-sort" name="sort" defaultValue={filters.sort}>
              {COMPANY_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {c.sorts[sort]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit">{c.apply}</Button>
            {filtered ? (
              <Button asChild variant="ghost">
                <Link href={`/${segment}/empresas`}>{c.clear}</Link>
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {all.length > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {fill(c.count, { n: shown.length })}
        </p>
      ) : null}
      {all.length > 0 && shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
          {c.noMatch}
        </p>
      ) : null}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((company) => (
          <li key={company.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3 p-5">
                <div className="flex items-start gap-3">
                  <OrganizationLogo
                    name={company.name}
                    type="bus_company"
                    logoUrl={company.logoUrl}
                    className="h-12 w-12"
                  />
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{company.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {[company.city, company.state].filter(Boolean).join(', ')}
                    </p>
                  </div>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  {company.rating.average ? (
                    <span className="font-medium">
                      {fill(c.ratingOf, {
                        value: company.rating.average.toFixed(1),
                        n: company.rating.count,
                      })}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{c.noRating}</span>
                  )}
                  <span className="text-muted-foreground">
                    {company.routes === 1 ? c.oneRoute : fill(c.manyRoutes, { n: company.routes })}
                  </span>
                </p>
                <ReliabilityBadge reliability={company.reliability} t={t.catalog.reliability} />
                {company.cities.length > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{c.covers}: </span>
                    {company.cities.slice(0, 5).join(' · ')}
                    {company.cities.length > 5 ? ` +${company.cities.length - 5}` : ''}
                  </p>
                ) : null}
                <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                  {company.cheapestFare ? (
                    <span className="font-medium text-foreground">
                      {fill(c.cheapestFrom, { price: money(company.cheapestFare) })}
                    </span>
                  ) : null}
                  {company.scheduleCount > 0 ? (
                    <span>{fill(c.departures, { n: company.scheduleCount })}</span>
                  ) : null}
                </p>
                <div className="mt-auto flex items-center justify-between gap-3 pt-2 text-sm font-medium">
                  <Link
                    className="text-primary hover:underline"
                    href={`/${segment}/empresas/${company.id}`}
                  >
                    {c.seeRoutes}
                  </Link>
                  <Link
                    className="text-muted-foreground hover:underline"
                    href={`/${segment}/lineas/${company.id}`}
                  >
                    {c.viewLine}
                  </Link>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
