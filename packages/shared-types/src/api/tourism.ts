import type { Locale } from '../i18n/locales.js';
import { httpsImageUrl } from './site.js';

/** Tourism offers the platform publishes (ADR-117). Not sold on the platform: people ask by WhatsApp. */
export const TOURISM_KINDS = ['package', 'experience', 'place'] as const;
export type TourismKind = (typeof TOURISM_KINDS)[number];

export const TOURISM_KIND_LABELS: Record<TourismKind, string> = {
  package: 'Paquete',
  experience: 'Experiencia',
  place: 'Establecimiento',
};

export const TOURISM_TITLE_MAX = 120;
export const TOURISM_SUMMARY_MAX = 300;
export const TOURISM_BODY_MAX = 4000;
export const TOURISM_LIST_MAX = 1200;
export const TOURISM_POLICY_MAX = 800;
export const TOURISM_GALLERY_MAX = 8;
export const TOURISM_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface TourismText {
  title?: string;
  summary?: string;
  body?: string;
  /** Photo address (https). */
  image?: string;
  /** What the price includes and does not: one item per line. */
  includes?: string;
  excludes?: string;
  /** Cancellation and change policy, free text. */
  cancellation?: string;
}

export interface TourismItem {
  id: string;
  slug: string;
  kind: TourismKind;
  published: boolean;
  featured: boolean;
  /** Lower first. */
  position: number;
  city: string;
  state: string;
  /** Starting price per person in US$, or null: ask. */
  priceFrom: string | null;
  durationLabel: string | null;
  /** More photos (https), after the cover. Same for every language. */
  gallery: string[];
  /** Short reference to quote when asking about it (`TUR-1A2B3C`). */
  code: string;
  /** Spanish is required; other languages fall back to it. */
  content: Partial<Record<Locale, TourismText>>;
  /** The operator that sells it (ADR-261); null: the platform's own offer. */
  operator: { id: string; name: string } | null;
  updatedAt: string;
}

export type SaveTourismItemRequest = Omit<TourismItem, 'id' | 'updatedAt' | 'code' | 'operator'>;

/** The reference people quote when they ask about an offer. */
export const tourismCode = (id: string): string =>
  `TUR-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

/** A list typed one item per line (what is included, what is not), without blanks or bullets. */
export const tourismLines = (value: string | undefined): string[] =>
  (value ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean);

export interface TourismFilters {
  kind?: TourismKind;
  city?: string;
  /** Highest starting price in US$; offers with no price ("ask") stay in. */
  maxPrice?: number;
  q?: string;
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** The offers that match the visitor's filters (city compared without accents or case). */
export function filterTourism(
  items: TourismItem[],
  filters: TourismFilters,
  locale: Locale,
): TourismItem[] {
  const city = filters.city ? fold(filters.city) : '';
  const q = filters.q ? fold(filters.q.trim()) : '';
  return items.filter((item) => {
    if (filters.kind && item.kind !== filters.kind) return false;
    if (city && fold(item.city) !== city) return false;
    if (
      filters.maxPrice !== undefined &&
      item.priceFrom &&
      Number(item.priceFrom) > filters.maxPrice
    )
      return false;
    if (q) {
      const text = tourismText(item, locale);
      const haystack = fold(`${text.title} ${text.summary} ${item.city} ${item.state}`);
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/** The cities that have offers, most offers first, for the city filter. */
export function tourismCities(items: TourismItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.city, (counts.get(item.city) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([city]) => city);
}

export function tourismText(
  item: TourismItem,
  locale: Locale,
): Required<Omit<TourismText, 'image'>> {
  const pick = (field: keyof TourismText) =>
    item.content[locale]?.[field]?.trim() || item.content.es?.[field]?.trim() || '';
  return {
    title: pick('title'),
    summary: pick('summary'),
    body: pick('body'),
    includes: pick('includes'),
    excludes: pick('excludes'),
    cancellation: pick('cancellation'),
  };
}

/** Where an uploaded photo is served from (the API), as saved in an offer's gallery (ADR-265). */
export const TOURISM_PHOTO_PATH = /^\/api\/v1\/tourism\/photos\/[0-9a-f-]{36}$/;

/** A photo address an offer may keep: an https image or one of the platform's own uploads. */
export function tourismImage(value: string | null | undefined): string | null {
  const url = value?.trim() ?? '';
  return TOURISM_PHOTO_PATH.test(url) ? url : httpsImageUrl(url);
}

/** The photo of an offer: this language's, else Spanish's (an https image or an upload). */
export function pickTourismImage(
  content: Partial<Record<Locale, { image?: string }>> | undefined,
  locale: Locale,
): string | null {
  return tourismImage(content?.[locale]?.image) ?? tourismImage(content?.es?.image);
}
