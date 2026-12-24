import type { CatalogTerminal } from '@vtp/shared-types';
import { fold } from './routes-list';

export const TERMINAL_SORTS = ['place', 'name', 'routes', 'companies'] as const;
export type TerminalSort = (typeof TERMINAL_SORTS)[number];

export interface TerminalFilters {
  q: string;
  state: string;
  kind: string;
  sort: TerminalSort;
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';

/** The filters in the address of `/terminales`; anything unknown is ignored. */
export function parseTerminalFilters(
  params: Record<string, string | string[] | undefined>,
): TerminalFilters {
  const sort = first(params.sort);
  return {
    q: first(params.q),
    state: first(params.state),
    kind: first(params.kind),
    sort: (TERMINAL_SORTS as readonly string[]).includes(sort) ? (sort as TerminalSort) : 'place',
  };
}

export function filterTerminals(list: CatalogTerminal[], filters: TerminalFilters) {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  return list.filter((item) => {
    if (filters.state && item.state !== filters.state) return false;
    if (filters.kind && item.kind !== filters.kind) return false;
    if (words.length === 0) return true;
    const text = fold(`${item.name} ${item.city} ${item.state} ${item.address ?? ''}`);
    return words.every((word) => text.includes(word));
  });
}

/** `place` keeps state, city, name; the others put the busiest first. */
export function sortTerminals(list: CatalogTerminal[], sort: TerminalSort): CatalogTerminal[] {
  const place = (a: CatalogTerminal, b: CatalogTerminal) =>
    a.state.localeCompare(b.state) || a.city.localeCompare(b.city) || a.name.localeCompare(b.name);
  const by =
    (value: (item: CatalogTerminal) => number) => (a: CatalogTerminal, b: CatalogTerminal) =>
      value(b) - value(a) || place(a, b);
  const compare =
    sort === 'name'
      ? (a: CatalogTerminal, b: CatalogTerminal) => a.name.localeCompare(b.name)
      : sort === 'routes'
        ? by((item) => item.routes)
        : sort === 'companies'
          ? by((item) => item.companies)
          : place;
  return [...list].sort(compare);
}

/** Terminals grouped by state, in the order they arrive (callers sort first). */
export function groupByState(list: CatalogTerminal[]): [string, CatalogTerminal[]][] {
  const groups = new Map<string, CatalogTerminal[]>();
  for (const item of list) groups.set(item.state, [...(groups.get(item.state) ?? []), item]);
  return [...groups];
}

export const terminalStates = (list: CatalogTerminal[]) =>
  [...new Set(list.map((item) => item.state))].sort((a, b) => a.localeCompare(b));

/** A link that opens the point in a map app; null while the terminal has no coordinates. */
export function mapLink(item: Pick<CatalogTerminal, 'latitude' | 'longitude'>): string | null {
  if (item.latitude === null || item.longitude === null) return null;
  return `https://www.openstreetmap.org/?mlat=${item.latitude}&mlon=${item.longitude}#map=17/${item.latitude}/${item.longitude}`;
}
