import {
  boolean,
  date,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { PROPOSAL_SETTLEMENT_FREQUENCIES } from '@vtp/shared-types';
import { users } from '../identity/identity.schema.js';

export const proposalSettlementFrequency = pgEnum(
  'proposal_settlement_frequency',
  PROPOSAL_SETTLEMENT_FREQUENCIES,
);

/**
 * What staff know about one transport company, to print the pilot agreement, the commercial
 * proposal and the "what to bring" sheet (ADR-332). Only paper: nothing reads it but the admin.
 */
export const proposals = pgTable('proposals', {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  vtpName: text().notNull().default(''),
  vtpRif: text().notNull().default(''),
  vtpAddress: text().notNull().default(''),
  companyName: text().notNull(),
  companyRif: text().notNull().default(''),
  companyAddress: text().notNull().default(''),
  representativeName: text().notNull().default(''),
  representativeId: text().notNull().default(''),
  routes: text().notNull().default(''),
  startDate: date({ mode: 'string' }),
  durationDays: integer().notNull().default(60),
  pilotCommissionPercent: text().notNull().default(''),
  afterCommissionPercent: text().notNull().default(''),
  settlementFrequency: proposalSettlementFrequency().notNull().default('weekly'),
  supportChannel: text().notNull().default(''),
  supportHours: text().notNull().default(''),
  noticeDays: integer().notNull().default(7),
  refundPolicy: text().notNull().default(''),
  mayNameCompany: boolean().notNull().default(false),
  jurisdiction: text().notNull().default(''),
  city: text().notNull().default(''),
  createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type ProposalRow = typeof proposals.$inferSelect;
