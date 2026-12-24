import { httpsImageUrl } from '@vtp/shared-types';

const photo = (id: number) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&h=650&w=940`;

/** VenRuta's photos of its main cities; the admin sets one per city in /admin/destinations (ADR-124). */
const CITY_PHOTOS: Record<string, string> = {
  caracas: photo(38556235),
  valencia: photo(14951613),
  maracay: photo(14948046),
  barquisimeto: photo(17154092),
  maracaibo: photo(996954),
  mérida: photo(19199162),
  'puerto la cruz': photo(9457200),
  'san cristóbal': photo(19128209),
};
const ANY_CITY_PHOTO = CITY_PHOTOS.caracas!;

/** The photo the admin set for the city, else ours for its name, else a generic one. Only https. */
export const cityPhoto = (city: string, image: string | null | undefined): string =>
  httpsImageUrl(image) ?? CITY_PHOTOS[city.toLowerCase()] ?? ANY_CITY_PHOTO;
