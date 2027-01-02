import { httpsImageUrl } from '@vtp/shared-types';
import { sitePhoto } from './site-photos';

/** Our photos of the main cities (`public/fotos`); the admin sets one per city in /admin/destinations (ADR-124). */
const CITY_PHOTOS: Record<string, string> = {
  caracas: sitePhoto('caracas'),
  valencia: sitePhoto('valencia'),
  maracay: sitePhoto('maracay'),
  barquisimeto: sitePhoto('barquisimeto'),
  maracaibo: sitePhoto('maracaibo'),
  mérida: sitePhoto('merida'),
  'puerto la cruz': sitePhoto('puerto-la-cruz'),
  'san cristóbal': sitePhoto('san-cristobal'),
};
const ANY_CITY_PHOTO = CITY_PHOTOS.caracas!;

/** The photo the admin set for the city, else ours for its name, else a generic one. Only https. */
export const cityPhoto = (city: string, image: string | null | undefined): string =>
  httpsImageUrl(image) ?? CITY_PHOTOS[city.toLowerCase()] ?? ANY_CITY_PHOTO;
