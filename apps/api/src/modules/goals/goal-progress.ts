import {
  addDaysIso,
  GOAL_CUMULATIVE_METRICS,
  type Goal,
  type GoalMetric,
  type GoalPeriod,
  type GoalProgress,
  type PlatformMetrics,
} from '@vtp/shared-types';

/** First and last Venezuelan day of the month or quarter that holds `today`. */
export function periodBounds(period: GoalPeriod, today: string): { from: string; to: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const firstMonth = period === 'month' ? month : Math.floor((month - 1) / 3) * 3 + 1;
  const months = period === 'month' ? 1 : 3;
  const from = `${year}-${String(firstMonth).padStart(2, '0')}-01`;
  const next = firstMonth + months;
  const nextFirst =
    next > 12
      ? `${year + 1}-${String(next - 12).padStart(2, '0')}-01`
      : `${year}-${String(next).padStart(2, '0')}-01`;
  return { from, to: addDaysIso(nextFirst, -1) };
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** What a platform metric reads for a goal (money in the goal's currency). */
export function metricValue(
  metric: GoalMetric,
  currency: string | null,
  metrics: PlatformMetrics,
): number {
  const sales = metrics.sales.filter((s) => !currency || s.currency === currency);
  switch (metric) {
    case 'commission':
      return sales.reduce((n, s) => n + Number(s.commission), 0);
    case 'gross_sales':
      return sales.reduce((n, s) => n + Number(s.gross), 0);
    case 'paid_bookings':
      return metrics.sales.reduce((n, s) => n + s.bookings, 0);
    case 'new_users':
      return metrics.newUsers;
    case 'active_organizations':
      return Object.values(metrics.activeOrganizations).reduce((n, c) => n + c, 0);
    case 'taxi_rides_completed':
      return metrics.taxiRides.completed;
  }
}

/** Fewer days than this and a projection says nothing: do not call the goal behind yet. */
const MIN_DAYS_TO_PROJECT = 3;

/**
 * Where a figure goal stands: reached, on pace to reach it, or behind. Cumulative figures are
 * projected to the end of the period at their pace so far; pictures of today (active companies)
 * are compared as they are.
 */
export function progressOf(input: {
  metric: GoalMetric;
  current: number;
  target: number;
  from: string;
  to: string;
  today: string;
}): GoalProgress {
  const { metric, current, target, from, to, today } = input;
  const total = daysBetween(from, to) + 1;
  const elapsed = Math.min(total, Math.max(1, daysBetween(from, today) + 1));
  const cumulative = GOAL_CUMULATIVE_METRICS.includes(metric);
  const projected = cumulative ? (current / elapsed) * total : current;
  const state: GoalProgress['state'] =
    current >= target
      ? 'reached'
      : projected >= target || (cumulative && elapsed < MIN_DAYS_TO_PROJECT)
        ? 'on_track'
        : 'behind';
  const text = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
  return {
    periodFrom: from,
    periodTo: to,
    current: text(current),
    percent: Math.round((current / target) * 100),
    elapsedPercent: Math.round((elapsed / total) * 100),
    projected: text(cumulative ? Math.round(projected * 100) / 100 : current),
    state,
  };
}

const WEIGHT = { behind: 0, on_track: 1, reached: 2 } as const;

/** Behind figures and overdue milestones first, what is done last. */
export function sortGoals(goals: Goal[]): Goal[] {
  const rank = (g: Goal) =>
    g.progress ? WEIGHT[g.progress.state] : g.overdue ? 0 : g.status === 'done' ? 3 : 1;
  return [...goals].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}
