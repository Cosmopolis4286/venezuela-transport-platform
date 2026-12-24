import type { RoadReport } from '@vtp/shared-types';
import { Camera, MapPin, OctagonAlert, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import {
  ROAD_SORTS,
  filterReports,
  isSerious,
  minutesBetween,
  parseRoadFilters,
  reportMapLink,
  sortReports,
  spanText,
  summarize,
} from '@/lib/roads-list';
import { getRoadReports } from '@/lib/server/site';
import { localeSegment } from '@vtp/shared-types';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.roads.title, description: t.roads.intro };
}

/**
 * `/es/estado-vias`: active road and service notices; unverified ones are marked (ADR-128). The
 * ones that can stop a trip go first, and the list can be searched and filtered from the address
 * (ADR-264).
 */
export default function RoadConditionsPage({ searchParams }: PageProps<'/[lang]/estado-vias'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <RoadConditions searchParams={searchParams} />
    </Suspense>
  );
}

async function RoadConditions({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const r = t.roads;
  const segment = localeSegment(locale);
  const filters = parseRoadFilters(await searchParams);
  const all: RoadReport[] = await getRoadReports();
  const shown = sortReports(filterReports(all, filters), filters.sort);
  const summary = summarize(all);
  const now = new Date();
  const filtered = Boolean(
    filters.q || filters.category || filters.route || filters.only || filters.sort !== 'relevance',
  );
  const categories = [...new Set(all.map((report) => report.category))];
  const routes = [...new Set(all.map((report) => report.routeName).filter(Boolean))] as string[];
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
  const stats: [string, number][] = [
    [r.summary.total, summary.total],
    [r.summary.verified, summary.verified],
    [r.summary.serious, summary.serious],
    [r.summary.routes, summary.routes],
  ];

  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{r.title}</h1>
        <p className="mt-1 max-w-3xl text-muted-foreground">{r.intro}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {fill(r.updated, { time: when.format(now) })}
        </p>
      </header>

      {all.length > 0 ? (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-card p-4">
              <dd className="text-2xl font-bold">{value}</dd>
              <dt className="text-sm text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
      ) : null}
      {all.length === 0 ? <p className="text-muted-foreground">{r.empty}</p> : null}

      {all.length > 0 ? (
        <form
          method="get"
          action={`/${segment}/estado-vias`}
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="sm:col-span-2">
            <Field label={r.search} htmlFor="roads-q">
              <Input
                id="roads-q"
                name="q"
                type="search"
                defaultValue={filters.q}
                placeholder={r.searchPlaceholder}
                maxLength={80}
              />
            </Field>
          </div>
          <Field label={r.category} htmlFor="roads-category">
            <Select id="roads-category" name="category" defaultValue={filters.category}>
              <option value="">{r.all}</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {r.categories[category]}
                </option>
              ))}
            </Select>
          </Field>
          {routes.length > 0 ? (
            <Field label={r.route} htmlFor="roads-route">
              <Select id="roads-route" name="route" defaultValue={filters.route}>
                <option value="">{r.all}</option>
                {routes.map((route) => (
                  <option key={route} value={route}>
                    {route}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={r.sort} htmlFor="roads-sort">
            <Select id="roads-sort" name="sort" defaultValue={filters.sort}>
              {ROAD_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {r.sorts[sort]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                name="only"
                value="verified"
                defaultChecked={filters.only === 'verified'}
                className="h-4 w-4"
              />
              {r.onlyVerified}
            </label>
            <Button type="submit">{r.apply}</Button>
            {filtered ? (
              <Button asChild variant="ghost">
                <Link href={`/${segment}/estado-vias`}>{r.clear}</Link>
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {all.length > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {fill(r.count, { n: shown.length })}
        </p>
      ) : null}
      {all.length > 0 && shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
          {r.noMatch}
        </p>
      ) : null}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((report) => {
          const serious = isSerious(report);
          const map = reportMapLink(report);
          const left = minutesBetween(now, new Date(report.expiresAt));
          return (
            <li key={report.id}>
              <Card className={serious ? 'h-full border-destructive/40' : 'h-full'}>
                <CardContent className="flex h-full flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {serious ? (
                      <OctagonAlert className="h-4 w-4 text-destructive" aria-hidden />
                    ) : (
                      <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
                    )}
                    <h2 className="font-semibold">{r.categories[report.category]}</h2>
                    <Badge variant={report.status === 'verified' ? 'success' : 'warning'}>
                      {report.status === 'verified' ? r.verified : r.pending}
                    </Badge>
                  </div>
                  {serious ? (
                    <p className="text-xs font-medium text-destructive">{r.serious}</p>
                  ) : null}
                  <p className="text-sm">
                    {report.place}
                    {report.routeName ? ` · ${report.routeName}` : ''}
                  </p>
                  {report.note ? (
                    <p className="text-sm text-muted-foreground">{report.note}</p>
                  ) : null}
                  <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
                    <span title={when.format(new Date(report.createdAt))}>
                      {fill(r.reported, {
                        span: spanText(minutesBetween(new Date(report.createdAt), now), r.units),
                      })}
                    </span>
                    <span>
                      {left < 60
                        ? r.expiresSoon
                        : fill(r.expires, { span: spanText(left, r.units) })}
                    </span>
                    {report.hasEvidence && report.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1">
                        <Camera aria-hidden className="h-3 w-3" />
                        {r.evidence}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {fill(r.confirmations, { still: report.stillThere, cleared: report.cleared })}
                  </p>
                  {map ? (
                    <a
                      href={map}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <MapPin aria-hidden className="h-3 w-3" />
                      {r.openMap}
                    </a>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">{r.how}</p>
    </div>
  );
}
