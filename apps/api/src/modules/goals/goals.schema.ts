import { sql } from 'drizzle-orm';
import { check, date, numeric, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { GOAL_KINDS, GOAL_METRICS, GOAL_PERIODS, MILESTONE_STATUSES } from '@vtp/shared-types';
import { users } from '../identity/identity.schema.js';
import { currency } from '../network/network.schema.js';

export const goalKind = pgEnum('goal_kind', GOAL_KINDS);
export const goalMetric = pgEnum('goal_metric', GOAL_METRICS);
export const goalPeriod = pgEnum('goal_period', GOAL_PERIODS);
export const milestoneStatus = pgEnum('milestone_status', MILESTONE_STATUSES);

/**
 * What the platform's staff want to reach (ADR-304): a figure the system measures from the
 * platform metrics (`kind = 'metric'`) or a strategic milestone marked by hand (`'milestone'`).
 */
export const goals = pgTable(
  'goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: goalKind().notNull(),
    title: text().notNull(),
    note: text(),
    metric: goalMetric(),
    /** Only for goals counted in money. */
    currency: currency(),
    period: goalPeriod(),
    target: numeric({ precision: 14, scale: 2 }),
    status: milestoneStatus(),
    /** Venezuelan calendar day. */
    dueOn: date({ mode: 'string' }),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'goals_shape_check',
      sql`(${t.kind} = 'metric' and ${t.metric} is not null and ${t.period} is not null and ${t.target} > 0 and ${t.status} is null)
        or (${t.kind} = 'milestone' and ${t.status} is not null and ${t.metric} is null and ${t.target} is null)`,
    ),
  ],
);

/**
 * The Monday note about goals behind schedule was already decided for a week (ADR-304): one row
 * per Monday, inserted with `on conflict do nothing`, so it goes out once with several instances.
 */
export const goalDigests = pgTable('goal_digests', {
  weekStart: date({ mode: 'string' }).primaryKey(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type GoalRow = typeof goals.$inferSelect;
