import { boolean, jsonb, pgTable, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import type { SiteContent } from '@vtp/shared-types';

/** Header entries of the public website, in order (ADR-115). A missing row means the default. */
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
