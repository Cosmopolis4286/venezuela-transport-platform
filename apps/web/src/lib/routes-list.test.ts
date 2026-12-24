import type { CatalogRoute } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { corridorsOf, durationText, filterRoutes, parseRouteFilters } from './routes-list';

const NO_HISTORY = {
  windowDays: 90,
  trips: 0,
  completed: 0,
  cancelled: 0,
  missed: 0,
  rate: null,
  level: null,
};
const route = (over: Partial<CatalogRoute>): CatalogRoute => ({
  id: 'r',
  name: 'Ruta',
  mode: 'bus',
  organizationId: 'o1',
  organizationName: 'Expresos Delta',
  originId: 'a',
  originCity: 'Casacoima',
  destinationId: 'b',
  destinationCity: 'Tucupita',
  stops: 3,
  serviceNotice: null,
  fare: { amount: '10.00', currency: 'USD' },
  durationMinutes: 180,
  scheduleCount: 2,
  firstTime: '06:00',
  lastTime: '15:00',
  reliability: NO_HISTORY as CatalogRoute['reliability'],
  ...over,
});

describe('parseRouteFilters', () => {
  it('trims, ignores unknown sorts and takes the first of repeated values', () => {
    expect(parseRouteFilters({ q: '  tucu ', sort: 'nope', from: ['A', 'B'] })).toMatchObject({
      q: 'tucu',
      sort: 'name',
      from: 'A',
    });
    expect(parseRouteFilters({ sort: 'price' }).sort).toBe('price');
  });
});

describe('filterRoutes', () => {
  const all = [
    route({ id: '1' }),
    route({ id: '2', organizationId: 'o2', organizationName: 'Línea Bolívar', mode: 'car' }),
    route({ id: '3', destinationCity: 'San Félix' }),
  ];
  const f = (patch: object) => ({ ...parseRouteFilters({}), ...patch });
  it('searches without accents and by every word', () => {
    expect(filterRoutes(all, f({ q: 'linea bolivar' })).map((r) => r.id)).toEqual(['2']);
    expect(filterRoutes(all, f({ q: 'san felix casacoima' })).map((r) => r.id)).toEqual(['3']);
  });
  it('filters by city, company and mode', () => {
    expect(filterRoutes(all, f({ to: 'Tucupita' }))).toHaveLength(2);
    expect(filterRoutes(all, f({ company: 'o2' })).map((r) => r.id)).toEqual(['2']);
    expect(filterRoutes(all, f({ mode: 'car' })).map((r) => r.id)).toEqual(['2']);
  });
});

describe('corridorsOf', () => {
  it('groups the same origin and destination and puts the cheapest option first', () => {
    const corridors = corridorsOf(
      [
        route({ id: '1', fare: { amount: '12.00', currency: 'USD' }, durationMinutes: 150 }),
        route({ id: '2', organizationName: 'Otra', fare: { amount: '8.00', currency: 'USD' } }),
        route({ id: '3', destinationCity: 'San Félix', fare: null, durationMinutes: null }),
      ],
      'name',
    );
    expect(corridors.map((c) => c.key)).toEqual(['Casacoima→San Félix', 'Casacoima→Tucupita']);
    const tucupita = corridors[1]!;
    expect(tucupita.routes.map((r) => r.id)).toEqual(['2', '1']);
    expect(tucupita.cheapest?.amount).toBe('8.00');
    expect(tucupita.shortest).toBe(150);
    expect(tucupita.departures).toBe(4);
  });
  it('sorts corridors by price, duration or departures, those without data last', () => {
    const list = [
      route({ id: '1', destinationCity: 'A', fare: { amount: '9.00', currency: 'USD' } }),
      route({ id: '2', destinationCity: 'B', fare: null, durationMinutes: 60, scheduleCount: 9 }),
      route({ id: '3', destinationCity: 'C', fare: { amount: '5.00', currency: 'USD' } }),
    ];
    expect(corridorsOf(list, 'price').map((c) => c.destinationCity)).toEqual(['C', 'A', 'B']);
    expect(corridorsOf(list, 'duration')[0]!.destinationCity).toBe('B');
    expect(corridorsOf(list, 'departures')[0]!.destinationCity).toBe('B');
  });
});

describe('durationText', () => {
  it('writes hours and minutes', () => {
    expect(durationText(45, 'h', 'min')).toBe('45 min');
    expect(durationText(120, 'h', 'min')).toBe('2 h');
    expect(durationText(200, 'h', 'min')).toBe('3 h 20 min');
  });
});
