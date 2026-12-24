import type { CatalogRoute } from '@vtp/shared-types';

export const ROUTE_SORTS = ['name', 'price', 'duration', 'departures'] as const;
export type RouteSort = (typeof ROUTE_SORTS)[number];

export interface RouteFilters {
  q: string;
  from: string;
  to: string;
  company: string;
  mode: string;
  sort: RouteSort;
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';

/** The filters in the address of `/rutas`; anything unknown is ignored. */
export function parseRouteFilters(params: Record<string, string | string[] | undefined>) {
  const sort = first(params.sort);
  return {
    q: first(params.q),
    from: first(params.from),
    to: first(params.to),
    company: first(params.company),
    mode: first(params.mode),
    sort: (ROUTE_SORTS as readonly string[]).includes(sort) ? (sort as RouteSort) : 'name',
  } satisfies RouteFilters;
}

/** Lower case without accents, so "Maracaibo" finds "maracaibo" and "Bolivar" finds "Bolívar". */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function filterRoutes(routes: CatalogRoute[], filters: RouteFilters): CatalogRoute[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  return routes.filter((route) => {
    if (filters.from && route.originCity !== filters.from) return false;
    if (filters.to && route.destinationCity !== filters.to) return false;
    if (filters.company && route.organizationId !== filters.company) return false;
    if (filters.mode && route.mode !== filters.mode) return false;
    if (words.length === 0) return true;
    const text = fold(
      `${route.originCity} ${route.destinationCity} ${route.organizationName} ${route.name}`,
    );
    return words.every((word) => text.includes(word));
  });
}

/** The same origin and destination, offered by one or more companies. */
export interface Corridor {
  key: string;
  originCity: string;
  destinationCity: string;
  routes: CatalogRoute[];
  /** The lowest fare among the options that have one (in each option's own currency). */
  cheapest: CatalogRoute['fare'];
  shortest: number | null;
  departures: number;
}

const amount = (route: CatalogRoute) => (route.fare ? Number(route.fare.amount) : Infinity);
const minutes = (route: CatalogRoute) => route.durationMinutes ?? Infinity;

export function corridorsOf(routes: CatalogRoute[], sort: RouteSort): Corridor[] {
  const groups = new Map<string, CatalogRoute[]>();
  for (const route of routes) {
    const key = `${route.originCity}→${route.destinationCity}`;
    groups.set(key, [...(groups.get(key) ?? []), route]);
  }
  const corridors = [...groups].map(([key, list]): Corridor => {
    // Within a corridor: the cheapest first, ties by the shortest trip, then by company name.
    const options = [...list].sort(
      (a, b) =>
        amount(a) - amount(b) ||
        minutes(a) - minutes(b) ||
        a.organizationName.localeCompare(b.organizationName),
    );
    const priced = options.find((route) => route.fare);
    const times = options.map((route) => route.durationMinutes).filter((m): m is number => !!m);
    return {
      key,
      originCity: options[0]!.originCity,
      destinationCity: options[0]!.destinationCity,
      routes: options,
      cheapest: priced?.fare ?? null,
      shortest: times.length ? Math.min(...times) : null,
      departures: options.reduce((sum, route) => sum + route.scheduleCount, 0),
    };
  });
  const byName = (a: Corridor, b: Corridor) =>
    a.originCity.localeCompare(b.originCity) || a.destinationCity.localeCompare(b.destinationCity);
  return corridors.sort((a, b) => {
    if (sort === 'price') {
      return (
        (a.cheapest ? Number(a.cheapest.amount) : Infinity) -
          (b.cheapest ? Number(b.cheapest.amount) : Infinity) || byName(a, b)
      );
    }
    if (sort === 'duration') {
      return (a.shortest ?? Infinity) - (b.shortest ?? Infinity) || byName(a, b);
    }
    if (sort === 'departures') return b.departures - a.departures || byName(a, b);
    return byName(a, b);
  });
}

/** `3 h 20 min`, `45 min`; the unit words come from the messages. */
export function durationText(totalMinutes: number, h: string, min: string): string {
  const hours = Math.floor(totalMinutes / 60);
  const rest = totalMinutes % 60;
  if (hours === 0) return `${rest} ${min}`;
  return rest === 0 ? `${hours} ${h}` : `${hours} ${h} ${rest} ${min}`;
}

/** Distinct, sorted values for a filter list. */
export const distinct = (values: string[]) =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b));
