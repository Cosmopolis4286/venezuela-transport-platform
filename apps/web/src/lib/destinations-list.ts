import type { CatalogDestination } from '@vtp/shared-types';
import { fold } from './routes-list';

export const DESTINATION_SORTS = ['name', 'routes', 'companies', 'price'] as const;
export type DestinationSort = (typeof DESTINATION_SORTS)[number];

export interface DestinationFilters {
  q: string;
  state: string;
  sort: DestinationSort;
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';

/** The filters in the address of `/destinos`; anything unknown is ignored. */
export function parseDestinationFilters(
  params: Record<string, string | string[] | undefined>,
): DestinationFilters {
  const sort = first(params.sort);
  return {
    q: first(params.q),
    state: first(params.state),
    sort: (DESTINATION_SORTS as readonly string[]).includes(sort)
      ? (sort as DestinationSort)
      : 'name',
  };
}

export function filterDestinations(
  list: CatalogDestination[],
  filters: DestinationFilters,
): CatalogDestination[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  return list.filter((item) => {
    if (filters.state && item.state !== filters.state) return false;
    if (words.length === 0) return true;
    const text = fold(`${item.city} ${item.state}`);
    return words.every((word) => text.includes(word));
  });
}

/** Cities without the data being sorted on go last; ties fall back to the name. */
export function sortDestinations(
  list: CatalogDestination[],
  sort: DestinationSort,
): CatalogDestination[] {
  const value = (item: CatalogDestination): number => {
    switch (sort) {
      case 'routes':
        return -(item.routesIn + item.routesOut);
      case 'companies':
        return -item.companies;
      case 'price':
        return item.cheapestFare ? Number(item.cheapestFare.amount) : Infinity;
      default:
        return 0;
    }
  };
  return [...list].sort((a, b) => value(a) - value(b) || a.city.localeCompare(b.city));
}

export const destinationStates = (list: CatalogDestination[]) =>
  [...new Set(list.map((item) => item.state))].sort((a, b) => a.localeCompare(b));
