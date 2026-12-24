import {
  boolean,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { TOURISM_KINDS, type TourismText } from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';

export const tourismKind = pgEnum('tourism_kind', TOURISM_KINDS);

/** Packages, experiences and places the platform publishes on its tourism page (ADR-117). */
export const tourismItems = pgTable(
  'tourism_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull(),
    kind: tourismKind().notNull(),
    published: boolean().notNull().default(false),
    featured: boolean().notNull().default(false),
    position: smallint().notNull().default(100),
    city: text().notNull(),
    state: text().notNull(),
    priceFrom: numeric({ precision: 12, scale: 2 }),
    durationLabel: text(),
    /** More photos (https), after the cover (ADR-253). */
    gallery: jsonb().$type<string[]>().notNull().default([]),
    /** `{ es: { title, summary, body }, en?: …, 'pt-BR'?: … }` */
    content: jsonb().$type<Record<string, TourismText>>().notNull().default({}),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('tourism_items_slug_idx').on(t.slug),
    index('tourism_items_list_idx').on(t.published, t.kind, t.position),
  ],
);
