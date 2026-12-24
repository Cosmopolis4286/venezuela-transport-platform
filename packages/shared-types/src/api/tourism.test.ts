import { describe, expect, it } from 'vitest';
import { departureIsBookable, type TourismDeparture } from './tourism-departures.js';
import {
  filterTourism,
  tourismCities,
  tourismCode,
  tourismLines,
  type TourismItem,
} from './tourism.js';

const item = (over: Partial<TourismItem>): TourismItem => ({
  id: '1a2b3c4d-0000-0000-0000-000000000000',
  operator: null,
  slug: 'x',
  kind: 'package',
  published: true,
  featured: false,
  position: 100,
  city: 'Tucupita',
  state: 'Delta Amacuro',
  priceFrom: '50.00',
  durationLabel: null,
  gallery: [],
  code: 'TUR-1A2B3C',
  content: { es: { title: 'Delta del Orinoco', summary: 'Navega por los caños' } },
  updatedAt: '2026-12-24T00:00:00Z',
  ...over,
});

describe('tourism helpers', () => {
  it('builds a short code from the id', () => {
    expect(tourismCode('1a2b3c4d-0000-0000-0000-000000000000')).toBe('TUR-1A2B3C');
  });

  it('reads one item per line without bullets or blanks', () => {
    expect(tourismLines('- Lancha\n\n• Comidas\n  * Guía  \n')).toEqual([
      'Lancha',
      'Comidas',
      'Guía',
    ]);
    expect(tourismLines(undefined)).toEqual([]);
  });

  it('filters by kind, city without accents, price (keeping "ask") and text', () => {
    const items = [
      item({ slug: 'a' }),
      item({
        slug: 'b',
        kind: 'place',
        city: 'Ciudad Bolívar',
        priceFrom: '120.00',
        content: { es: { title: 'Posada' } },
      }),
      item({ slug: 'c', city: 'San Félix', priceFrom: null, content: { es: { title: 'Salto' } } }),
    ];
    const slugs = (f: Parameters<typeof filterTourism>[1]) =>
      filterTourism(items, f, 'es').map((i) => i.slug);
    expect(slugs({})).toEqual(['a', 'b', 'c']);
    expect(slugs({ kind: 'place' })).toEqual(['b']);
    expect(slugs({ city: 'ciudad bolivar' })).toEqual(['b']);
    expect(slugs({ city: 'san felix' })).toEqual(['c']);
    expect(slugs({ maxPrice: 100 })).toEqual(['a', 'c']);
    expect(slugs({ q: 'CAÑOS' })).toEqual(['a']);
    expect(slugs({ q: 'bolivar', maxPrice: 50 })).toEqual([]);
  });

  it('lists cities with the most offers first', () => {
    expect(
      tourismCities([
        item({ city: 'B' }),
        item({ city: 'A' }),
        item({ city: 'B' }),
        item({ city: 'C' }),
      ]),
    ).toEqual(['B', 'A', 'C']);
  });
});

describe('departureIsBookable', () => {
  const base: TourismDeparture = {
    id: 'd',
    itemId: 'i',
    startsAt: '2027-01-10T12:00:00Z',
    capacity: 10,
    booked: 4,
    available: 6,
    price: '50.00',
    ownPrice: null,
    status: 'open',
  };
  const now = new Date('2027-01-01T00:00:00Z');
  it('is open while it is in the future, open and has seats', () => {
    expect(departureIsBookable(base, now)).toBe(true);
    expect(departureIsBookable({ ...base, available: 0 }, now)).toBe(false);
    expect(departureIsBookable({ ...base, status: 'cancelled' }, now)).toBe(false);
    expect(departureIsBookable({ ...base, startsAt: '2026-12-31T00:00:00Z' }, now)).toBe(false);
  });
});
