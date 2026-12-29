import type { ProfitDay, ProfitFigures } from '@vtp/shared-types';

/** What came in over the period (before expenses), as a number. */
export function incomeOf(f: Pick<ProfitFigures, 'appEarned' | 'cash' | 'own'>): number {
  return Number(f.appEarned) + Number(f.cash) + Number(f.own);
}

/** Share of the income the driver kept, in whole percent; null when nothing came in. */
export function marginPercent(f: Pick<ProfitFigures, 'appEarned' | 'cash' | 'own' | 'net'>) {
  const income = incomeOf(f);
  return income > 0 ? Math.round((Number(f.net) / income) * 100) : null;
}

/**
 * How much better or worse than the period before, in whole percent of that period's net.
 * Null when there is nothing to compare with (no earlier movement, or it was zero).
 */
export function changePercent(current: string, previous: string | undefined): number | null {
  if (previous === undefined) return null;
  const before = Number(previous);
  if (!Number.isFinite(before) || before === 0) return null;
  return Math.round(((Number(current) - before) / Math.abs(before)) * 100);
}

/** The best day and the average income of the days that had any. Null when none had. */
export function dayStats(
  days: readonly Pick<ProfitDay, 'date' | 'income'>[],
): { best: { date: string; income: number }; average: number; active: number } | null {
  const active = days.filter((d) => Number(d.income) > 0);
  if (!active.length) return null;
  const best = active.reduce((a, b) => (Number(b.income) > Number(a.income) ? b : a));
  const total = active.reduce((sum, d) => sum + Number(d.income), 0);
  return {
    best: { date: best.date, income: Number(best.income) },
    average: total / active.length,
    active: active.length,
  };
}

/** The three places money comes from, biggest first, leaving out the empty ones. */
export function incomeSources(
  f: Pick<ProfitFigures, 'appEarned' | 'cash' | 'own'>,
): { source: 'app' | 'own' | 'cash'; amount: string }[] {
  return (
    [
      { source: 'app', amount: f.appEarned },
      { source: 'own', amount: f.own },
      { source: 'cash', amount: f.cash },
    ] as const
  )
    .filter((s) => Number(s.amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .map((s) => ({ source: s.source, amount: s.amount }));
}
