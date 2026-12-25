import type { Locale } from '../i18n/locales.js';
import type { ServiceNotice } from './network.js';
import type { Reliability } from './reliability.js';
import type { Rating } from './reviews.js';

/** Header entries of the public website; their addresses are fixed, the admin edits label, order and visibility (ADR-116). */
export const SITE_MENU_KEYS = [
  'search',
  'routes',
  'destinations',
  'companies',
  'terminals',
  'taxi',
  'tourism',
  'booking',
  'app',
] as const;
export type SiteMenuKey = (typeof SITE_MENU_KEYS)[number];

/** Path after `/<lang>` of each header entry. */
export const SITE_MENU_PATHS: Record<SiteMenuKey, string> = {
  search: '',
  routes: '/rutas',
  destinations: '/destinos',
  companies: '/empresas',
  terminals: '/terminales',
  taxi: '/taxi',
  tourism: '/turismo',
  booking: '/buscar-reserva',
  app: '/app',
};

export const SITE_MENU_LABEL_MAX = 40;
export const SITE_FIELD_MAX = 1500;

/** How a landing field is typed in the admin form: one line, several lines, or `title | text` per line. */
export type SiteFieldKind = 'text' | 'textarea' | 'lines' | 'pairs';

export interface SiteFieldSpec {
  name: string;
  label: string;
  kind: SiteFieldKind;
}

export type SitePage = 'landing' | 'taxi' | 'tourism' | 'shared';

/** The sections of the landing page and the texts of the pages with editable intros and the texts each one lets the admin change. */
export const SITE_MODULES = {
  hero: {
    page: 'landing',
    label: 'Portada',
    fields: [
      { name: 'heading', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
      { name: 'image', label: 'Imagen de fondo (URL https)', kind: 'text' },
    ],
  },
  trust: {
    page: 'landing',
    label: 'Garantías (bajo el buscador)',
    fields: [{ name: 'items', label: 'Una por línea', kind: 'lines' }],
  },
  popular: {
    page: 'landing',
    label: 'Destinos populares',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'more', label: 'Texto del enlace «ver todos»', kind: 'text' },
    ],
  },
  featured: {
    page: 'landing',
    label: 'Rutas destacadas',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'more', label: 'Texto del enlace «ver todas»', kind: 'text' },
    ],
  },
  tourismPreview: {
    page: 'landing',
    label: 'Turismo en la portada',
    fields: [
      { name: 'kicker', label: 'Etiqueta', kind: 'text' },
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
      { name: 'more', label: 'Texto del enlace «ver todo»', kind: 'text' },
    ],
  },
  how: {
    page: 'landing',
    label: 'Cómo funciona',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'steps', label: 'Pasos (Título | texto, uno por línea)', kind: 'pairs' },
    ],
  },
  benefits: {
    page: 'landing',
    label: 'Beneficios',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'passengersTitle', label: 'Título para pasajeros', kind: 'text' },
      { name: 'passengerItems', label: 'Para pasajeros (Título | texto)', kind: 'pairs' },
      { name: 'companiesTitle', label: 'Título para empresas', kind: 'text' },
      { name: 'companyItems', label: 'Para empresas (Título | texto)', kind: 'pairs' },
    ],
  },
  taxiBand: {
    page: 'landing',
    label: 'Taxi en la portada',
    fields: [
      { name: 'badge', label: 'Etiqueta', kind: 'text' },
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
      { name: 'items', label: 'Lista (una por línea)', kind: 'lines' },
      { name: 'cta', label: 'Texto del botón', kind: 'text' },
      { name: 'image', label: 'Imagen (URL https)', kind: 'text' },
    ],
  },
  cta: {
    page: 'landing',
    label: 'Llamado a transportistas',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
    ],
  },
  faq: {
    page: 'landing',
    label: 'Preguntas frecuentes',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'items', label: 'Preguntas (Pregunta | respuesta, una por línea)', kind: 'pairs' },
    ],
  },
  help: {
    page: 'landing',
    label: 'Ayuda y contacto',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'email', label: 'Correo de soporte', kind: 'text' },
      { name: 'phone', label: 'Teléfono de soporte', kind: 'text' },
      { name: 'image', label: 'Imagen (URL https)', kind: 'text' },
    ],
  },
  access: {
    page: 'landing',
    label: 'Panel de inicio de sesión y registro',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
      { name: 'image', label: 'Imagen de fondo (URL https)', kind: 'text' },
    ],
  },
  footer: {
    page: 'shared',
    label: 'Pie de página (todas las páginas públicas)',
    fields: [
      { name: 'about', label: 'Descripción de la plataforma', kind: 'textarea' },
      { name: 'email', label: 'Correo de contacto', kind: 'text' },
      { name: 'phone', label: 'Teléfono de contacto', kind: 'text' },
      { name: 'location', label: 'Ubicación', kind: 'text' },
    ],
  },
  taxi: {
    page: 'taxi',
    label: 'Página de taxi',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
      { name: 'steps', label: 'Pasos (Título | texto, uno por línea)', kind: 'pairs' },
      { name: 'cta', label: 'Texto del botón', kind: 'text' },
    ],
  },
  tourism: {
    page: 'tourism',
    label: 'Página de turismo',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
    ],
  },
} as const satisfies Record<
  string,
  { page: SitePage; label: string; fields: readonly SiteFieldSpec[] }
>;
export type SiteModuleKey = keyof typeof SITE_MODULES;
export const SITE_MODULE_KEYS = Object.keys(SITE_MODULES) as SiteModuleKey[];

/** Texts per language; a missing or empty field falls back to the built-in text. */
export type SiteContent = Partial<Record<Locale, Record<string, string>>>;

export interface SiteMenuItem {
  key: SiteMenuKey;
  enabled: boolean;
  /** Label per language; empty falls back to the built-in label. */
  labels: Partial<Record<Locale, string>>;
}

export interface SiteModule {
  key: SiteModuleKey;
  enabled: boolean;
  content: SiteContent;
}

/** Everything the public website needs to draw the header and the landing, already in order. */
/** What the platform calls itself and its logo, edited in the admin (ADR-120). */
export interface SiteBrand {
  /** Short name shown next to the logo, in titles and in the footer. */
  name: string;
  /** Subtitle of the sign-in screen and of the page titles; empty when none. */
  tagline: string;
  /** Path to the uploaded logo on the API (`/site/brand/logo?v=…`), or null for the built-in mark. */
  logoPath: string | null;
}

export const BRAND_NAME_MAX = 40;
export const BRAND_TAGLINE_MAX = 80;
/** What shows until the admin saves a brand, and when the API is down. */
export const DEFAULT_BRAND: SiteBrand = {
  name: 'VTP',
  tagline: 'Transporte terrestre en Venezuela',
  logoPath: null,
};

export interface UpdateSiteBrandRequest {
  name: string;
  tagline: string;
}

export interface SiteConfig {
  menu: SiteMenuItem[];
  modules: SiteModule[];
  brand: SiteBrand;
  updatedAt: string | null;
}

export type UpdateSiteConfigRequest = Pick<SiteConfig, 'menu' | 'modules'>;

/** Parses the admin's `title | text` lines. */
export function parsePairs(value: string | undefined): [string, string][] {
  return (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title = '', ...rest] = line.split('|');
      return [title.trim(), rest.join('|').trim()] as [string, string];
    })
    .filter(([title]) => title !== '');
}

export function parseLines(value: string | undefined): string[] {
  return (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

// --- Public catalog (routes, destinations, companies and terminals pages) ---------------------

export interface CatalogRoute {
  id: string;
  name: string;
  mode: string;
  organizationId: string;
  organizationName: string;
  originId: string;
  originCity: string;
  destinationId: string;
  destinationCity: string;
  stops: number;
  /** The line says it is not running now (ADR-058); null when it runs. */
  serviceNotice: ServiceNotice | null;
  /** End to end fare, when the route has one (ADR-259). */
  fare: { amount: string; currency: string } | null;
  /** Minutes from the first to the last stop, from the stop times; null when not entered. */
  durationMinutes: number | null;
  /** Current weekly schedules, and the earliest and latest time of day (`HH:MM`). */
  scheduleCount: number;
  firstTime: string | null;
  lastTime: string | null;
  reliability: Reliability;
}

export interface CatalogDestination {
  city: string;
  state: string;
  terminals: number;
  /** Routes that end in this city. */
  routesIn: number;
  /** A terminal of the city, to prefill the search. */
  stopId: string;
  /** Photo set by the platform, or null (the web uses its default). */
  image: string | null;
  /** Routes that start in this city. */
  routesOut: number;
  /** Companies with a route that starts or ends here. */
  companies: number;
  /** The lowest end to end fare of the routes that end here (ADR-261). */
  cheapestFare: { amount: string; currency: string } | null;
  /** The platform's short text about the city, per language. */
  summaries: Partial<Record<Locale, string>>;
}

export interface CatalogCompany {
  id: string;
  name: string;
  type: string;
  city: string | null;
  state: string | null;
  routes: number;
  /** Departures that ran in the last 30 days (ADR-131). */
  reliability: Reliability;
  /** The company's brand mark (a path of the API), null while it has none (ADR-260). */
  logoUrl: string | null;
  /** Stars from its passengers; `average` is null with fewer than `RATING_PUBLIC_MIN_COUNT`. */
  rating: Rating;
  /** Every city its routes touch, sorted. */
  cities: string[];
  /** Its lowest end to end fare, when any route has one (each in its own currency). */
  cheapestFare: { amount: string; currency: string } | null;
  /** Current weekly departures across its routes. */
  scheduleCount: number;
}

export interface CatalogTerminal {
  id: string;
  name: string;
  city: string;
  state: string;
  address: string | null;
  /** `terminal` (bus) or `dock` (boats). */
  kind: string;
  /** WGS 84, null while the stop has no point (ADR-263). */
  latitude: number | null;
  longitude: number | null;
  /** Interurban routes that stop here. */
  routes: number;
  /** Companies with a route that stops here. */
  companies: number;
}

// --- Landing page ------------------------------------------------------------------------------

/** A route people search a lot: a chip under the search that prefills it (ADR-274). */
export interface HomeRouteChip {
  originId: string;
  originCity: string;
  destinationId: string;
  destinationCity: string;
  fare: { amount: string; currency: string } | null;
}

/**
 * `GET /catalog/home` (public): what the landing page needs, in one small answer instead of the
 * four full catalog lists (ADR-274).
 */
export interface CatalogHome {
  stats: { routes: number; companies: number; destinations: number; terminals: number };
  /** The cities with the most routes, busiest first. */
  destinations: CatalogDestination[];
  /** Running routes with the most schedules, at most one per pair of cities. */
  routes: CatalogRoute[];
  /** The same pairs as `routes` plus a few more, for the chips under the search. */
  chips: HomeRouteChip[];
}

// --- Detail pages ------------------------------------------------------------------------------

export interface CatalogRouteDetail extends CatalogRoute {
  stopList: { id: string; name: string; city: string; minutesFromOrigin: number }[];
  schedules: { time: string; days: number[]; serviceClass: string }[];
}

/** `GET /catalog/terminals/:id`: one terminal, the routes that stop there and its neighbours (ADR-263). */
export interface CatalogTerminalDetail extends CatalogTerminal {
  routeList: CatalogRoute[];
  /** Other terminals of the same city. */
  sameCity: CatalogTerminal[];
  /** Id of one terminal of the city: the destination page and the search use it. */
  cityStopId: string;
}

export interface CatalogCompanyDetail extends CatalogCompany {
  routeList: CatalogRoute[];
}

/** Text the platform wrote about a city, per language. */
export type DestinationContent = Partial<
  Record<Locale, { summary?: string; body?: string; image?: string }>
>;

/** An image address the platform may draw: `https` only, no spaces, quotes or brackets (it goes into CSS and `src`). */
export function httpsImageUrl(value: string | null | undefined): string | null {
  const url = value?.trim() ?? '';
  return /^https:\/\/[^\s"'()<>\\]{1,500}$/.test(url) ? url : null;
}

/** The photo of a city or offer: this language's, else Spanish's. */
export function pickImage(
  content: Partial<Record<Locale, { image?: string }>> | undefined,
  locale: Locale,
): string | null {
  return httpsImageUrl(content?.[locale]?.image) ?? httpsImageUrl(content?.es?.image);
}

export interface CatalogDestinationDetail {
  city: string;
  state: string;
  terminals: CatalogTerminal[];
  arriving: CatalogRoute[];
  departing: CatalogRoute[];
  content: DestinationContent;
}

export interface AdminDestinationRow {
  city: string;
  state: string;
  stopId: string;
  hasProfile: boolean;
}

export interface UpdateDestinationRequest {
  content: DestinationContent;
}
