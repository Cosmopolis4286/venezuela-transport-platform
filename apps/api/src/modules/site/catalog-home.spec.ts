import type {
  CatalogCompany,
  CatalogDestination,
  CatalogRoute,
  CatalogTerminal,
} from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { buildHome } from './catalog-home.js';

const route = (over: Partial<CatalogRoute>): CatalogRoute =>
  ({
    id: 'r',
    name: 'R',
    originId: 'a',
    originCity: 'A',
    destinationId: 'b',
    destinationCity: 'B',
    serviceNotice: null,
    fare: null,
    scheduleCount: 1,
    organizationId: 'o',
    ...over,
  }) as CatalogRoute;
const dest = (city: string, routesIn: number, routesOut: number) =>
  ({ city, routesIn, routesOut }) as CatalogDestination;

describe('buildHome', () => {
  it('keeps one route per pair of cities, the busiest first, and skips the ones not running', () => {
    const home = buildHome(
      [
        route({ id: '1', scheduleCount: 2 }),
        route({ id: '2', scheduleCount: 9 }),
        route({ id: '3', originCity: 'C', originId: 'c', scheduleCount: 5 }),
        route({ id: '4', originCity: 'D', originId: 'd', serviceNotice: {} as never }),
        route({ id: '5', originCity: 'E', originId: 'e', scheduleCount: 0 }),
      ],
      [dest('Z', 0, 0), dest('A', 1, 4), dest('B', 3, 0)],
      [{} as CatalogCompany],
      [{} as CatalogTerminal, {} as CatalogTerminal],
    );
    expect(home.routes.map((r) => r.id)).toEqual(['2', '3']);
    expect(home.chips).toHaveLength(2);
    expect(home.destinations.map((d) => d.city)).toEqual(['A', 'B']);
    expect(home.stats).toEqual({ routes: 5, companies: 1, destinations: 2, terminals: 2 });
  });
});
