import type { Locale } from '../i18n/locales.js';

/** Header entries of the public website; their addresses are fixed, the admin edits label, order and visibility (ADR-116). */
export const SITE_MENU_KEYS = [
  'search',
  'routes',
  'destinations',
  'companies',
  'terminals',
  'taxi',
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

/** The sections of the landing page and the texts each one lets the admin change. */
export const SITE_MODULES = {
  hero: {
    label: 'Portada',
    fields: [
      { name: 'heading', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'textarea' },
    ],
  },
  trust: {
    label: 'Garantías (bajo el buscador)',
    fields: [{ name: 'items', label: 'Una por línea', kind: 'lines' }],
  },
  how: {
    label: 'Cómo funciona',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
      { name: 'steps', label: 'Pasos (Título | texto, uno por línea)', kind: 'pairs' },
    ],
  },
  benefits: {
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
  cta: {
    label: 'Llamado a transportistas',
    fields: [
      { name: 'title', label: 'Título', kind: 'text' },
      { name: 'intro', label: 'Texto', kind: 'text' },
    ],
  },
} as const satisfies Record<string, { label: string; fields: readonly SiteFieldSpec[] }>;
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
export interface SiteConfig {
  menu: SiteMenuItem[];
  modules: SiteModule[];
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
}

export interface CatalogDestination {
  city: string;
  state: string;
  terminals: number;
  /** Routes that end in this city. */
  routesIn: number;
  /** A terminal of the city, to prefill the search. */
  stopId: string;
}

export interface CatalogCompany {
  id: string;
  name: string;
  type: string;
  city: string | null;
  state: string | null;
  routes: number;
}

export interface CatalogTerminal {
  id: string;
  name: string;
  city: string;
  state: string;
  address: string | null;
  routes: number;
}
