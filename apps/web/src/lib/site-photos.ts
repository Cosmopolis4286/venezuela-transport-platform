/**
 * The website's own photos, served from `public/fotos` (no third party sees the visitor's address,
 * and a photo never disappears because someone else's server is down). They are free-to-use Pexels
 * photos (Pexels License: commercial use, no attribution required), reduced to 940×650 px JPEG.
 * The administration can still replace any of them with its own address in `/admin`.
 *
 * Source (Pexels photo id) of each one, in case it has to be downloaded again or replaced:
 * caracas 38556235, valencia 14951613, maracay 14948046, barquisimeto 17154092,
 * maracaibo 996954, merida 19199162, puerto-la-cruz 9457200, san-cristobal 19128209,
 * taxi 3230239, ayuda 14948085.
 */
export const SITE_PHOTOS = [
  'caracas',
  'valencia',
  'maracay',
  'barquisimeto',
  'maracaibo',
  'merida',
  'puerto-la-cruz',
  'san-cristobal',
  'taxi',
  'ayuda',
] as const;

export type SitePhoto = (typeof SITE_PHOTOS)[number];

export const sitePhoto = (name: SitePhoto): string => `/fotos/${name}.jpg`;
