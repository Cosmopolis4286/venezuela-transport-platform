import type { CatalogCompany } from '@vtp/shared-types';
import { fold } from './routes-list';

export const COMPANY_SORTS = ['name', 'rating', 'punctual', 'routes', 'price'] as const;
export type CompanySort = (typeof COMPANY_SORTS)[number];

export interface CompanyFilters {
  q: string;
  city: string;
  sort: CompanySort;
}

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 80) ?? '';

/** The filters in the address of `/empresas`; anything unknown is ignored. */
export function parseCompanyFilters(
  params: Record<string, string | string[] | undefined>,
): CompanyFilters {
  const sort = first(params.sort);
  return {
    q: first(params.q),
    city: first(params.city),
    sort: (COMPANY_SORTS as readonly string[]).includes(sort) ? (sort as CompanySort) : 'name',
  };
}

export function filterCompanies(
  companies: CatalogCompany[],
  filters: CompanyFilters,
): CatalogCompany[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  return companies.filter((company) => {
    if (filters.city && !company.cities.includes(filters.city)) return false;
    if (words.length === 0) return true;
    const text = fold(
      `${company.name} ${company.city ?? ''} ${company.state ?? ''} ${company.cities.join(' ')}`,
    );
    return words.every((word) => text.includes(word));
  });
}

/** Companies without the data being sorted on go last; ties fall back to the name. */
export function sortCompanies(companies: CatalogCompany[], sort: CompanySort): CatalogCompany[] {
  const value = (company: CatalogCompany): number => {
    switch (sort) {
      case 'rating':
        return -(company.rating.average ?? -1);
      case 'punctual':
        return -(company.reliability.rate ?? -1);
      case 'routes':
        return -company.routes;
      case 'price':
        return company.cheapestFare ? Number(company.cheapestFare.amount) : Infinity;
      default:
        return 0;
    }
  };
  return [...companies].sort((a, b) => value(a) - value(b) || a.name.localeCompare(b.name));
}

/** Distinct, sorted cities across every company's routes. */
export const companyCities = (companies: CatalogCompany[]) =>
  [...new Set(companies.flatMap((company) => company.cities))].sort((a, b) => a.localeCompare(b));
