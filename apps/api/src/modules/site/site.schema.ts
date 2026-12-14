import { boolean, jsonb, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import type { SiteContent } from '@vtp/shared-types';

/** Header entries of the public website, in order (ADR-116). A missing row means the default. */
export const siteMenuItems = pgTable('site_menu_items', {
  key: text().primaryKey(),
  position: smallint().notNull(),
  enabled: boolean().notNull().default(true),
  /** `{ es?: string; en?: string; 'pt-BR'?: string }` */
  labels: jsonb().$type<Record<string, string>>().notNull().default({}),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Sections of the landing page, in order, with the texts the admin overrode per language. */
export const siteModules = pgTable('site_modules', {
  key: text().primaryKey(),
  position: smallint().notNull(),
  enabled: boolean().notNull().default(true),
  content: jsonb().$type<SiteContent>().notNull().default({}),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** What the platform wrote about a city, shown on its destination page (ADR-117). */
export const destinationProfiles = pgTable('destination_profiles', {
  city: text().primaryKey(),
  /** `{ es?: { summary, body }, en?: …, 'pt-BR'?: … }` */
  content: jsonb()
    .$type<Record<string, { summary?: string; body?: string }>>()
    .notNull()
    .default({}),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** The platform's name and logo: one row, `key = 'brand'` (ADR-119). No row means the built-in brand. */
export const siteBrand = pgTable('site_brand', {
  key: text().primaryKey(),
  name: text().notNull(),
  tagline: text().notNull().default(''),
  /** Where the logo lives in `FileStorage`; null while none was uploaded. */
  logoKey: text(),
  logoContentType: text(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
