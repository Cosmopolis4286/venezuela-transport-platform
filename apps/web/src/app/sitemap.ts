import { LOCALES, SITE_MENU_PATHS, localeSegment } from '@vtp/shared-types';
import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/server/site-url';

/** Public pages that exist in every language and are worth indexing, besides the menu ones. */
const EXTRA_PATHS = ['/encomiendas', '/estado-vias'];

/**
 * One entry per public page and language, each pointing to its translations (`hreflang`). Only
 * static pages: routes, destinations and companies have their own addresses that the admin can
 * change, so they are found through the links on these pages. Empty without `PUBLIC_WEB_URL`:
 * a sitemap needs absolute addresses.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await siteOrigin();
  if (!origin) return [];
  const paths = [
    ...new Set([
      ...Object.values(SITE_MENU_PATHS).filter((path) => path !== '/app' && path !== '/taxi'),
      ...EXTRA_PATHS,
    ]),
  ];
  return paths.flatMap((path) => {
    const languages = Object.fromEntries(
      LOCALES.map((locale) => [locale, `${origin.origin}/${localeSegment(locale)}${path}`]),
    );
    return LOCALES.map((locale) => ({
      url: languages[locale]!,
      changeFrequency: path === '' ? ('daily' as const) : ('weekly' as const),
      priority: path === '' ? 1 : 0.6,
      alternates: { languages },
    }));
  });
}
