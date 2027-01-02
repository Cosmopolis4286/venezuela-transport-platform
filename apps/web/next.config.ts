import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // `globalNotFound`: a branded 404 for addresses that match no page (there are two root layouts).
  experimental: { serverActions: { bodySizeLimit: '10mb' }, globalNotFound: true },
  // Security headers on every page (Caddy adds HSTS in production). The CSP only restricts what
  // needs no nonces: no framing (clickjacking), no plugins, forms and <base> only to this site.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      // The service worker must always be re-checked, so a fix reaches phones quickly.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, max-age=0' },
          { key: 'Content-Type', value: 'text/javascript; charset=utf-8' },
        ],
      },
      // Our photos (`public/fotos`) never change under the same name: the browser and any CDN keep
      // them a day, and for a week more show the old one while fetching the new. Next's default for
      // `public/` is `max-age=0`, which made every visit re-ask for 1.2 MB of photos (ADR-409).
      {
        source: '/fotos/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      // The booking lookup: never cached, and nothing about it leaves in the Referer header.
      {
        source: '/:lang/buscar-reserva',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
  // Docker builds set NEXT_OUTPUT=standalone; local `next start` keeps the default output.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Trace workspace dependencies from the monorepo root.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
