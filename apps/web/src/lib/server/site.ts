import 'server-only';
import {
  DEFAULT_BRAND,
  SITE_MENU_KEYS,
  SITE_MODULE_KEYS,
  type CatalogCompany,
  type CatalogCompanyDetail,
  type CatalogDestinationDetail,
  type CatalogRouteDetail,
  type CatalogTerminalDetail,
  type TaxiTerminal,
  type TerminalAvailability,
  type TourismDeparture,
  type TourismItem,
  type TourismKind,
  type TourismReviews,
  type CatalogDestination,
  type CatalogHome,
  type CatalogRoute,
  type CatalogTerminal,
  type RoadReport,
  type RouteDayStatus,
  type SiteBrand,
  type SiteConfig,
} from '@vtp/shared-types';
import { cacheLife } from 'next/cache';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import { ApiError, apiRequest } from './api';

/** What the site shows when nothing was ever saved, or the API is down: everything, in order. */
export const DEFAULT_SITE: SiteConfig = {
  menu: SITE_MENU_KEYS.map((key) => ({ key, enabled: true, labels: {} })),
  modules: SITE_MODULE_KEYS.map((key) => ({ key, enabled: true, content: {} })),
  brand: DEFAULT_BRAND,
  updatedAt: null,
};

/**
 * The site as the API has it, or `DEFAULT_SITE` when it cannot be reached. The fallback lives
 * inside the cached function on purpose: a failure that escapes a `use cache` function fails the
 * prerender (the build has no API) even if the caller catches it, so the metadata, which reads it
 * without `connection()`, would break `next build`. The default is cached only for the short
 * revalidation of `minutes`.
 */
async function cachedSite(): Promise<SiteConfig> {
  'use cache';
  cacheLife('minutes');
  try {
    return await apiRequest<SiteConfig>('/site', { auth: false, forwardClient: false });
  } catch {
    return DEFAULT_SITE;
  }
}

/** Header menu and landing sections edited in the admin; cached for a few minutes. */
export async function getSite(): Promise<SiteConfig> {
  await connection();
  try {
    return await cachedSite();
  } catch {
    return DEFAULT_SITE;
  }
}

/**
 * The brand for the page `<head>`: read from the cache directly, with no `connection()`, so the
 * metadata does not turn the whole route dynamic (Next flags that as an error in development).
 */
export async function getBrandForMetadata(): Promise<SiteBrand> {
  try {
    return (await cachedSite()).brand ?? DEFAULT_BRAND;
  } catch {
    return DEFAULT_BRAND;
  }
}

/** The platform's name and logo from the administration, or the built-in brand if the API is down. */
export async function getBrand(): Promise<SiteBrand> {
  return (await getSite()).brand ?? DEFAULT_BRAND;
}

async function cachedCatalog<T>(path: string): Promise<T[]> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<T[]>(path, { auth: false, forwardClient: false });
}

async function catalog<T>(path: string): Promise<T[]> {
  await connection();
  try {
    return await cachedCatalog<T>(path);
  } catch {
    return [];
  }
}

async function cachedHome(): Promise<CatalogHome> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<CatalogHome>('/catalog/home', { auth: false, forwardClient: false });
}

/** What the landing page needs, in one small request; null while the API is down. */
export async function getCatalogHome(): Promise<CatalogHome | null> {
  await connection();
  try {
    return await cachedHome();
  } catch {
    return null;
  }
}

export const getCatalogRoutes = () => catalog<CatalogRoute>('/catalog/routes');
export const getCatalogDestinations = () => catalog<CatalogDestination>('/catalog/destinations');
export const getCatalogCompanies = () => catalog<CatalogCompany>('/catalog/companies');
export const getRoadReports = () => catalog<RoadReport>('/road-reports');
export const getCatalogTerminals = () => catalog<CatalogTerminal>('/catalog/terminals');

async function cachedGet<T>(path: string): Promise<T | null> {
  'use cache';
  cacheLife('minutes');
  try {
    return await apiRequest<T>(path, { auth: false, forwardClient: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** A public detail by path; an unknown one is a 404 page, an API outage an error page. */
async function detail<T>(path: string): Promise<T> {
  await connection();
  const value = await cachedGet<T>(path);
  if (!value) notFound();
  return value;
}

export const getRouteDetail = (id: string) =>
  detail<CatalogRouteDetail>(`/catalog/routes/${encodeURIComponent(id)}`);
async function cachedRouteStatus(id: string): Promise<RouteDayStatus | null> {
  'use cache';
  cacheLife('seconds');
  try {
    return await apiRequest<RouteDayStatus>(`/catalog/routes/${encodeURIComponent(id)}/status`, {
      auth: false,
      forwardClient: false,
    });
  } catch {
    return null;
  }
}

/** Is the route running today? (ADR-312) Never breaks the page: without an answer, none is shown. */
export async function getRouteStatus(id: string): Promise<RouteDayStatus | null> {
  await connection();
  return cachedRouteStatus(id);
}

export const getCompanyDetail = (id: string) =>
  detail<CatalogCompanyDetail>(`/catalog/companies/${encodeURIComponent(id)}`);
export const getTerminalDetail = (stopId: string) =>
  detail<CatalogTerminalDetail>(`/catalog/terminals/${encodeURIComponent(stopId)}`);
export const getDestinationDetail = (stopId: string) =>
  detail<CatalogDestinationDetail>(`/catalog/destinations/${encodeURIComponent(stopId)}`);
export const getTourismItem = (slug: string) =>
  detail<TourismItem>(`/tourism/${encodeURIComponent(slug)}`);

/** Opinions of an offer; an unknown or failing one is «no reviews» (never breaks the page). */
export async function getTourismReviews(slug: string): Promise<TourismReviews> {
  await connection();
  const empty: TourismReviews = { average: null, count: 0, reviews: [] };
  try {
    return (
      (await cachedGet<TourismReviews>(`/tourism/${encodeURIComponent(slug)}/reviews`)) ?? empty
    );
  } catch {
    return empty;
  }
}

export const getTourismDepartures = (slug: string) =>
  catalog<TourismDeparture>(`/tourism/${encodeURIComponent(slug)}/departures`);

export async function getTourism(kind?: TourismKind): Promise<TourismItem[]> {
  return catalog<TourismItem>(kind ? `/tourism?kind=${kind}` : '/tourism');
}

/** Terminals with taxi lines and, for the first few, how many drivers are visible (ADR-063). */
export async function getTaxiTerminals(): Promise<
  { terminal: TaxiTerminal; availability: TerminalAvailability | null }[]
> {
  await connection();
  try {
    const terminals = await cachedTaxiTerminals();
    return await Promise.all(
      terminals.slice(0, 12).map(async (terminal) => ({
        terminal,
        availability: await cachedAvailability(terminal.id),
      })),
    );
  } catch {
    return [];
  }
}

async function cachedTaxiTerminals(): Promise<TaxiTerminal[]> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<TaxiTerminal[]>('/taxi/terminals', { auth: false, forwardClient: false });
}

async function cachedAvailability(stopId: string): Promise<TerminalAvailability | null> {
  'use cache';
  cacheLife('seconds');
  try {
    return await apiRequest<TerminalAvailability>(`/taxi/terminals/${stopId}/availability`, {
      auth: false,
      forwardClient: false,
    });
  } catch {
    return null;
  }
}
