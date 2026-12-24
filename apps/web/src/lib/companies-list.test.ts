import type { CatalogCompany } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  companyCities,
  filterCompanies,
  parseCompanyFilters,
  sortCompanies,
} from './companies-list';

const company = (over: Partial<CatalogCompany>): CatalogCompany =>
  ({
    id: 'c',
    name: 'Expresos Delta',
    type: 'bus_company',
    city: 'Casacoima',
    state: 'Delta Amacuro',
    routes: 2,
    reliability: { rate: null, level: null, trips: 0 },
    logoUrl: null,
    rating: { average: null, count: 0 },
    cities: ['Casacoima', 'Tucupita'],
    cheapestFare: null,
    scheduleCount: 0,
    ...over,
  }) as CatalogCompany;

describe('companies list', () => {
  it('parses filters, ignoring unknown sorts', () => {
    expect(parseCompanyFilters({ q: ' delta ', sort: 'x' })).toEqual({
      q: 'delta',
      city: '',
      sort: 'name',
    });
    expect(parseCompanyFilters({ sort: 'rating' }).sort).toBe('rating');
  });

  it('searches without accents and filters by a city it reaches', () => {
    const all = [
      company({ id: '1' }),
      company({ id: '2', name: 'Línea Bolívar', cities: ['Ciudad Bolívar'] }),
    ];
    const f = (patch: object) => ({ ...parseCompanyFilters({}), ...patch });
    expect(filterCompanies(all, f({ q: 'linea bolivar' })).map((c) => c.id)).toEqual(['2']);
    expect(filterCompanies(all, f({ city: 'Tucupita' })).map((c) => c.id)).toEqual(['1']);
    expect(companyCities(all)).toEqual(['Casacoima', 'Ciudad Bolívar', 'Tucupita']);
  });

  it('sorts with the companies lacking data last', () => {
    const list = [
      company({ id: 'a', name: 'A' }),
      company({ id: 'b', name: 'B', rating: { average: 4.5, count: 9 }, routes: 5 }),
      company({
        id: 'c',
        name: 'C',
        rating: { average: 3.9, count: 4 },
        cheapestFare: { amount: '3', currency: 'USD' },
      }),
    ];
    expect(sortCompanies(list, 'rating').map((c) => c.id)).toEqual(['b', 'c', 'a']);
    expect(sortCompanies(list, 'price').map((c) => c.id)).toEqual(['c', 'a', 'b']);
    expect(sortCompanies(list, 'routes')[0]!.id).toBe('b');
  });
});
