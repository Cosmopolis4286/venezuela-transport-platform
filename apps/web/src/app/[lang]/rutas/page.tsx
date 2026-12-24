import { formatMoney, localeSegment, todayInVenezuela, type Currency } from '@vtp/shared-types';
import { ArrowRight, Clock, Route as RouteIcon, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import {
  ROUTE_SORTS,
  corridorsOf,
  distinct,
  durationText,
  filterRoutes,
  parseRouteFilters,
} from '@/lib/routes-list';
import { getCatalogRoutes } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.routes.title, description: t.catalog.routes.intro };
}

/**
 * `/es/rutas`: the active routes grouped by corridor (origin → destination), with every company
 * that runs it side by side: fare, duration, times, reliability. Filters live in the address, so
 * a search can be shared and works without JavaScript.
 */
export default function RoutesPage({ searchParams }: PageProps<'/[lang]/rutas'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Routes searchParams={searchParams} />
    </Suspense>
  );
}

async function Routes({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const r = t.catalog.routes;
  const segment = localeSegment(locale);
  const filters = parseRouteFilters(await searchParams);
  const all = await getCatalogRoutes();
  const shown = filterRoutes(all, filters);
  const corridors = corridorsOf(shown, filters.sort);
  const today = todayInVenezuela();
  const filtered = Boolean(
    filters.q || filters.from || filters.to || filters.company || filters.mode,
  );
  const companies = [...new Map(all.map((x) => [x.organizationId, x.organizationName]))].sort(
    (a, b) => a[1].localeCompare(b[1]),
  );
  const modes = distinct(all.map((x) => x.mode));
  const money = (fare: { amount: string; currency: string }) =>
    formatMoney(fare.amount, fare.currency as Currency, locale);

  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{r.title}</h1>
        <p className="mt-1 text-muted-foreground">{r.intro}</p>
      </header>

      {all.length === 0 ? <p className="text-muted-foreground">{r.empty}</p> : null}

      {all.length > 0 ? (
        <form
          method="get"
          action={`/${segment}/rutas`}
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="sm:col-span-2 lg:col-span-2">
            <Field label={r.search} htmlFor="routes-q">
              <Input
                id="routes-q"
                name="q"
                type="search"
                defaultValue={filters.q}
                placeholder={r.searchPlaceholder}
                maxLength={80}
              />
            </Field>
          </div>
          <Field label={r.from} htmlFor="routes-from">
            <Select id="routes-from" name="from" defaultValue={filters.from}>
              <option value="">{r.all}</option>
              {distinct(all.map((x) => x.originCity)).map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={r.to} htmlFor="routes-to">
            <Select id="routes-to" name="to" defaultValue={filters.to}>
              <option value="">{r.all}</option>
              {distinct(all.map((x) => x.destinationCity)).map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={r.company} htmlFor="routes-company">
            <Select id="routes-company" name="company" defaultValue={filters.company}>
              <option value="">{r.all}</option>
              {companies.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          {modes.length > 1 ? (
            <Field label={r.mode} htmlFor="routes-mode">
              <Select id="routes-mode" name="mode" defaultValue={filters.mode}>
                <option value="">{r.allModes}</option>
                {modes.map((mode) => (
                  <option key={mode} value={mode}>
                    {r.modes[mode as keyof typeof r.modes] ?? mode}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={r.sort} htmlFor="routes-sort">
            <Select id="routes-sort" name="sort" defaultValue={filters.sort}>
              {ROUTE_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {r.sorts[sort]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit">{r.apply}</Button>
            {filtered || filters.sort !== 'name' ? (
              <Button asChild variant="ghost">
                <Link href={`/${segment}/rutas`}>{r.clear}</Link>
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {all.length > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {fill(r.count, { n: shown.length, c: corridors.length })}
        </p>
      ) : null}
      {all.length > 0 && corridors.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
          {r.noMatch}
        </p>
      ) : null}

      <ul className="grid gap-4 lg:grid-cols-2">
        {corridors.map((corridor) => (
          <li key={corridor.key}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-4 p-5">
                <div className="flex flex-col gap-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
                    {corridor.originCity}
                    <ArrowRight aria-hidden className="h-5 w-5 text-muted-foreground" />
                    {corridor.destinationCity}
                  </h2>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span>
                      {corridor.routes.length === 1
                        ? r.oneOption
                        : fill(r.options, { n: corridor.routes.length })}
                    </span>
                    {corridor.cheapest ? (
                      <span className="font-medium text-foreground">
                        {fill(r.cheapestFrom, { price: money(corridor.cheapest) })}
                      </span>
                    ) : null}
                    {corridor.shortest ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock aria-hidden className="h-3.5 w-3.5" />
                        {fill(r.shortestIs, {
                          time: durationText(corridor.shortest, r.hours, r.minutes),
                        })}
                      </span>
                    ) : null}
                  </p>
                </div>
                <ul className="flex flex-col divide-y rounded-xl border">
                  {corridor.routes.map((route) => (
                    <li key={route.id} className="flex flex-col gap-2 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/${segment}/empresas/${route.organizationId}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {route.organizationName}
                          </Link>
                          {route.mode !== 'bus' ? (
                            <Badge variant="outline">
                              {r.modes[route.mode as keyof typeof r.modes] ?? route.mode}
                            </Badge>
                          ) : null}
                          {route.serviceNotice ? (
                            <Badge variant="warning" className="gap-1">
                              <TriangleAlert aria-hidden className="h-3 w-3" />
                              {r.suspended}
                            </Badge>
                          ) : null}
                        </span>
                        <span className="font-semibold">
                          {route.fare ? (
                            money(route.fare)
                          ) : (
                            <span className="font-normal text-muted-foreground">{r.noFare}</span>
                          )}
                        </span>
                      </div>
                      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                        {route.durationMinutes ? (
                          <span>
                            {r.duration}: {durationText(route.durationMinutes, r.hours, r.minutes)}
                          </span>
                        ) : null}
                        <span>
                          {route.scheduleCount === 0
                            ? r.noSchedules
                            : `${route.scheduleCount === 1 ? r.oneSchedule : fill(r.perWeek, { n: route.scheduleCount })}${
                                route.firstTime &&
                                route.lastTime &&
                                route.firstTime !== route.lastTime
                                  ? ` · ${fill(r.between, { first: route.firstTime, last: route.lastTime })}`
                                  : route.firstTime
                                    ? ` · ${route.firstTime}`
                                    : ''
                              }`}
                        </span>
                        <span>
                          {route.stops} {r.stops}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <ReliabilityBadge
                          reliability={route.reliability}
                          t={t.catalog.reliability}
                        />
                        <span className="flex items-center gap-3">
                          <Link
                            href={`/${segment}/rutas/${route.id}`}
                            className="inline-flex items-center gap-1 text-muted-foreground hover:underline"
                          >
                            <RouteIcon aria-hidden className="h-3.5 w-3.5" />
                            {r.seeRoute}
                          </Link>
                          <Link
                            className="font-medium text-primary hover:underline"
                            href={`/${segment}/buscar?${new URLSearchParams({
                              from: route.originId,
                              to: route.destinationId,
                              date: today,
                            })}`}
                          >
                            {t.catalog.seeTrips}
                          </Link>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
