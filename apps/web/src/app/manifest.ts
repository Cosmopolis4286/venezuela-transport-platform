import type { MetadataRoute } from 'next';

/** Lets the site be added to the home screen; the service worker (`public/sw.js`) does the offline part. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VTP · Transporte en Venezuela',
    short_name: 'VTP',
    description: 'Busca y reserva viajes en autobús en Venezuela.',
    start_url: '/es',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0f172a',
    lang: 'es-VE',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
