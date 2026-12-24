import { date, numeric, pgEnum, pgTable } from 'drizzle-orm/pg-core';
import { BRL_RATE_SOURCES } from '@vtp/shared-types';
import { timestamps } from '../identity/identity.schema.js';

export const brlRateSource = pgEnum('brl_rate_source', BRL_RATE_SOURCES);

/** The official reais-per-dollar rate by day (ADR-227), written only by the sync job. */
export const brlRates = pgTable('brl_rates', {
  date: date().primaryKey(),
  unitsPerUsd: numeric({ precision: 18, scale: 6 }).notNull(),
  source: brlRateSource().notNull(),
  ...timestamps,
});
