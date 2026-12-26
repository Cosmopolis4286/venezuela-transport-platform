import type { Currency } from './network.js';

/**
 * What the platform's staff want to reach (ADR-304). Two kinds: figures the system measures by
 * itself from the platform metrics, and strategic milestones somebody marks by hand.
 */
export const GOAL_KINDS = ['metric', 'milestone'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

/** Figures measured by the system (the platform metrics of the goal's period). */
export const GOAL_METRICS = [
  'commission',
  'gross_sales',
  'paid_bookings',
  'new_users',
  'active_organizations',
  'taxi_rides_completed',
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GOAL_METRIC_LABELS: Record<GoalMetric, string> = {
  commission: 'Comisión cobrada',
  gross_sales: 'Ventas brutas',
  paid_bookings: 'Reservas pagadas',
  new_users: 'Usuarios nuevos',
  active_organizations: 'Empresas activas',
  taxi_rides_completed: 'Carreras de taxi y moto completadas',
};

/** Metrics counted in money: the goal needs a currency (dollars and bolívares are never added). */
export const GOAL_MONEY_METRICS: readonly GoalMetric[] = ['commission', 'gross_sales'];
/** Metrics that add up through the period; the others are a picture of today (not projected). */
export const GOAL_CUMULATIVE_METRICS: readonly GoalMetric[] = [
  'commission',
  'gross_sales',
  'paid_bookings',
  'new_users',
  'taxi_rides_completed',
];

export const GOAL_PERIODS = ['month', 'quarter'] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];
export const GOAL_PERIOD_LABELS: Record<GoalPeriod, string> = {
  month: 'Este mes',
  quarter: 'Este trimestre',
};

export const MILESTONE_STATUSES = ['pending', 'in_progress', 'done'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  done: 'Cumplido',
};

export const MAX_GOAL_TITLE_LENGTH = 120;
export const MAX_GOAL_NOTE_LENGTH = 500;
/** Biggest target a figure goal accepts. */
export const MAX_GOAL_TARGET = 1_000_000_000;

/** Where a figure goal stands against its target for the period so far. */
export interface GoalProgress {
  periodFrom: string;
  periodTo: string;
  /** What was measured so far (money with two decimals, counts as integers). */
  current: string;
  /** Percent of the target reached, rounded; may pass 100. */
  percent: number;
  /** Percent of the period already gone. */
  elapsedPercent: number;
  /** Where the period ends if the pace holds (the same as `current` for pictures of today). */
  projected: string;
  state: 'reached' | 'on_track' | 'behind';
}

export interface Goal {
  id: string;
  kind: GoalKind;
  title: string;
  note: string | null;
  /** Figure goals. */
  metric: GoalMetric | null;
  currency: Currency | null;
  period: GoalPeriod | null;
  target: string | null;
  /** Milestones. */
  status: MilestoneStatus | null;
  dueOn: string | null;
  createdAt: string;
  updatedAt: string;
  /** Figure goals only. */
  progress: GoalProgress | null;
  /** A milestone past its date and not done. */
  overdue: boolean;
}

/** `POST /admin/goals` (`goals.manage`). */
export interface CreateGoalRequest {
  kind: GoalKind;
  title: string;
  note?: string;
  metric?: GoalMetric;
  currency?: Currency;
  period?: GoalPeriod;
  target?: string;
  dueOn?: string;
}

/** `PATCH /admin/goals/:id` (`goals.manage`): only what is sent changes. */
export interface UpdateGoalRequest {
  title?: string;
  note?: string | null;
  target?: string;
  period?: GoalPeriod;
  dueOn?: string | null;
  status?: MilestoneStatus;
}
