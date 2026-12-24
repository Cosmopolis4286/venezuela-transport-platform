import type { CatalogDestination } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  destinationStates,
  filterDestinations,
  parseDestinationFilters,
  sortDestinations,
} from './destinations-list';

const dest = (over: Partial<CatalogDestination>): CatalogDestination => ({
  city: 'Tucupita',
  state: 'Delta Amacuro',
  terminals: 1,
  routesIn: 1,
  stopId: 's',
  image: null,
  routesOut: 1,
  companies: 1,
  cheapestFare: null,
  summaries: {},
  ...over,
});

describe('destinations list', () => {
  it('parses filters, ignoring unknown sorts', () => {
    expect(parseDestinationFilters({ q: ' tucu ', sort: 'x' })).toEqual({
      q: 'tucu',
      state: '',
      sort: 'name',
    });
    expect(parseDestinationFilters({ sort: 'price' }).sort).toBe('price');
  });

  it('searches without accents and filters by state', () => {
    const all = [
      dest({ city: 'Mérida', state: 'Mérida' }),
      dest({ city: 'Caracas', state: 'Distrito Capital' }),
    ];
    const f = (patch: object) => ({ ...parseDestinationFilters({}), ...patch });
    expect(filterDestinations(all, f({ q: 'merida' })).map((d) => d.city)).toEqual(['Mérida']);
    expect(filterDestinations(all, f({ state: 'Distrito Capital' }))).toHaveLength(1);
    expect(destinationStates(all)).toEqual(['Distrito Capital', 'Mérida']);
  });

  it('sorts with the cities lacking data last', () => {
    const list = [
      dest({ city: 'A' }),
      dest({
        city: 'B',
        routesIn: 5,
        companies: 3,
        cheapestFare: { amount: '9', currency: 'USD' },
      }),
      dest({ city: 'C', cheapestFare: { amount: '4', currency: 'USD' } }),
    ];
    expect(sortDestinations(list, 'routes')[0]!.city).toBe('B');
    expect(sortDestinations(list, 'companies')[0]!.city).toBe('B');
    expect(sortDestinations(list, 'price').map((d) => d.city)).toEqual(['C', 'B', 'A']);
  });
});
