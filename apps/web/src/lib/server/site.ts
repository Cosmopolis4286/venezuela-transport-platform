import 'server-only';
import {
  SITE_MENU_KEYS,
  SITE_MODULE_KEYS,
  type CatalogCompany,
  type CatalogDestination,
  type CatalogRoute,
  type CatalogTerminal,
  type SiteConfig,
} from '@vtp/shared-types';
import { cacheLife } from 'next/cache';
import { connection } from 'next/server';
import { apiRequest } from './api';

/** What the site shows when nothing was ever saved, or the API is down: everything, in order. */
export const DEFAULT_SITE: SiteConfig = {
  menu: SITE_MENU_KEYS.map((key) => ({ key, enabled: true, labels: {} })),
  modules: SITE_MODULE_KEYS.map((key) => ({ key, enabled: true, content: {} })),
  updatedAt: null,
};

async function cachedSite(): Promise<SiteConfig> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<SiteConfig>('/site', { auth: false, forwardClient: false });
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

async function cachedCatalog<T>(path: string): Promise<T[]> {
  'use cache';
  cacheLife('minutes');
  return apiRequest<T[]>(`/catalog/${path}`, { auth: false, forwardClient: false });
}

async function catalog<T>(path: string): Promise<T[]> {
  await connection();
  try {
    return await cachedCatalog<T>(path);
  } catch {
    return [];
  }
}

export const getCatalogRoutes = () => catalog<CatalogRoute>('routes');
export const getCatalogDestinations = () => catalog<CatalogDestination>('destinations');
export const getCatalogCompanies = () => catalog<CatalogCompany>('companies');
export const getCatalogTerminals = () => catalog<CatalogTerminal>('terminals');
