import { localeSegment } from '@vtp/shared-types';
import { Anchor, Building2, MapPin, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import {
  TERMINAL_SORTS,
  filterTerminals,
  groupByState,
  mapLink,
  parseTerminalFilters,
  sortTerminals,
  terminalStates,
} from '@/lib/terminals-list';
import { getCatalogTerminals } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.terminals.title, description: t.catalog.terminals.intro };
}

/**
 * `/es/terminales`: active terminals and docks grouped by state, with their routes, companies and
 * a map link. Search, state, type and order live in the address (ADR-263).
 */
export default function TerminalsPage({ searchParams }: PageProps<'/[lang]/terminales'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Terminals searchParams={searchParams} />
    </Suspense>
  );
}

async function Terminals({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const c = t.catalog.terminals;
  const segment = localeSegment(locale);
  const filters = parseTerminalFilters(await searchParams);
  const all = await getCatalogTerminals();
  const shown = sortTerminals(filterTerminals(all, filters), filters.sort);
  const filtered = Boolean(filters.q || filters.state || filters.kind || filters.sort !== 'place');
  const kinds = [...new Set(all.map((item) => item.kind))];
  // Grouped under state headings only in the default order; any other order is one list.
  const groups: [string | null, typeof shown][] =
    filters.sort === 'place' ? groupByState(shown) : [[null, shown]];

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
          action={`/${segment}/terminales`}
          className="grid gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5"
        >
          <Field label={c.search} htmlFor="terminals-q">
            <Input
              id="terminals-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={c.searchPlaceholder}
              maxLength={80}
            />
          </Field>
          <Field label={c.state} htmlFor="terminals-state">
            <Select id="terminals-state" name="state" defaultValue={filters.state}>
              <option value="">{c.all}</option>
              {terminalStates(all).map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
          </Field>
          {kinds.length > 1 ? (
            <Field label={c.kind} htmlFor="terminals-kind">
              <Select id="terminals-kind" name="kind" defaultValue={filters.kind}>
                <option value="">{c.all}</option>
                {kinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {c.kinds[kind as keyof typeof c.kinds] ?? kind}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={c.sort} htmlFor="terminals-sort">
            <Select id="terminals-sort" name="sort" defaultValue={filters.sort}>
              {TERMINAL_SORTS.map((sort) => (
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
                <Link href={`/${segment}/terminales`}>{c.clear}</Link>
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

      {groups.map(([state, items]) => (
        <section key={state ?? 'all'} className="flex flex-col gap-3">
          {state ? <h2 className="text-xl font-semibold">{state}</h2> : null}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((terminal) => {
              const map = mapLink(terminal);
              return (
                <li key={terminal.id}>
                  <Card className="h-full">
                    <CardContent className="flex h-full flex-col gap-2 p-4">
                      <h3 className="flex items-center gap-2 font-semibold">
                        {terminal.kind === 'dock' ? (
                          <Anchor aria-hidden className="h-4 w-4 text-primary" />
                        ) : (
                          <Store aria-hidden className="h-4 w-4 text-primary" />
                        )}
                        {terminal.name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {[terminal.city, terminal.address].filter(Boolean).join(' · ')}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span>
                          {terminal.routes === 1
                            ? c.oneRoute
                            : fill(c.manyRoutes, { n: terminal.routes })}
                        </span>
                        {terminal.companies > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Building2 aria-hidden className="h-3.5 w-3.5" />
                            {terminal.companies === 1
                              ? c.oneCompany
                              : fill(c.companiesCount, { n: terminal.companies })}
                          </span>
                        ) : null}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-3 pt-2 text-sm font-medium">
                        <Link
                          className="text-primary hover:underline"
                          href={`/${segment}/terminales/${terminal.id}`}
                        >
                          {c.seeTerminal}
                        </Link>
                        {map ? (
                          <a
                            className="inline-flex items-center gap-1 text-muted-foreground hover:underline"
                            href={map}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MapPin aria-hidden className="h-3.5 w-3.5" />
                            {c.openMap}
                          </a>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
