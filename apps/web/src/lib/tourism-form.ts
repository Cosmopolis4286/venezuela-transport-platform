import {
  LOCALES,
  TOURISM_KINDS,
  type SaveTourismDepartureRequest,
  type SaveTourismItemRequest,
  type TourismKind,
} from '@vtp/shared-types';
import { text } from '@/lib/server/form-actions';

/** The offer fields of the platform's and the operators' forms. */
export function readItem(form: FormData): SaveTourismItemRequest {
  const kind = text(form, 'kind');
  const price = text(form, 'priceFrom').replace(',', '.');
  const content: SaveTourismItemRequest['content'] = {};
  for (const locale of LOCALES) {
    content[locale] = {
      title: text(form, `title:${locale}`),
      summary: text(form, `summary:${locale}`),
      body: text(form, `body:${locale}`),
      image: text(form, `image:${locale}`),
      includes: text(form, `includes:${locale}`),
      excludes: text(form, `excludes:${locale}`),
      cancellation: text(form, `cancellation:${locale}`),
    };
  }
  return {
    slug: text(form, 'slug'),
    kind: (TOURISM_KINDS as readonly string[]).includes(kind) ? (kind as TourismKind) : 'package',
    published: form.get('published') === 'on',
    featured: form.get('featured') === 'on',
    position: Number(text(form, 'position') || 100),
    city: text(form, 'city'),
    state: text(form, 'state'),
    priceFrom: price || null,
    durationLabel: text(form, 'durationLabel') || null,
    // One address per line.
    gallery: text(form, 'gallery')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    content,
  };
}

/** The departure fields of both forms. */
export function readDeparture(form: FormData): SaveTourismDepartureRequest {
  const at = text(form, 'startsAt');
  const price = text(form, 'price').replace(',', '.');
  return {
    // The field is a local Venezuelan time (UTC-4, no daylight saving).
    startsAt: at ? `${at}:00-04:00` : '',
    capacity: Number(text(form, 'capacity') || 0),
    price: price || null,
    status: text(form, 'status') === 'cancelled' ? 'cancelled' : 'open',
  };
}
