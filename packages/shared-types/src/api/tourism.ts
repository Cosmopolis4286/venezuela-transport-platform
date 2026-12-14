import type { Locale } from '../i18n/locales.js';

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
export const TOURISM_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface TourismText {
  title?: string;
  summary?: string;
  body?: string;
  /** Photo address (https). */
  image?: string;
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
  /** Spanish is required; other languages fall back to it. */
  content: Partial<Record<Locale, TourismText>>;
  updatedAt: string;
}

export type SaveTourismItemRequest = Omit<TourismItem, 'id' | 'updatedAt'>;

export function tourismText(
  item: TourismItem,
  locale: Locale,
): Required<Omit<TourismText, 'image'>> {
  const pick = (field: keyof TourismText) =>
    item.content[locale]?.[field]?.trim() || item.content.es?.[field]?.trim() || '';
  return { title: pick('title'), summary: pick('summary'), body: pick('body') };
}
