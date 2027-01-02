import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/server/site-url';

/**
 * What crawlers may read: the public website yes; the signed-in areas, sign-in and sign-up, booking
 * lookups and taxi tracking links no (they are also `noindex`, this keeps bots from even asking).
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/portal',
        '/login',
        '/register',
        '/*/buscar-reserva',
        '/*/reserva/',
        '/*/reservar',
        '/*/taxi/',
        '/*/seguir/',
      ],
    },
    ...(origin ? { sitemap: `${origin.origin}/sitemap.xml`, host: origin.origin } : {}),
  };
}
