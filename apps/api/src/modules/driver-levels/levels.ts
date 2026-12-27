import {
  addDaysIso,
  MAX_LEVEL_COMMISSION_DISCOUNT,
  type DriverLevelHold,
  type DriverLevelProjection,
  type DriverLevelProgress,
  type DriverLevelRequirements,
  type DriverMetrics,
} from '@vtp/shared-types';

/** What a level asks, with the driver's numbers: one entry per requirement the level has. */
export function progressFor(
  requirements: DriverLevelRequirements,
  metrics: DriverMetrics,
): DriverLevelProgress[] {
  const items: DriverLevelProgress[] = [];
  if (requirements.minTrips > 0) {
    items.push({
      key: 'trips',
      current: metrics.trips,
      required: requirements.minTrips,
      met: metrics.trips >= requirements.minTrips,
    });
  }
  if (requirements.minMonths > 0) {
    items.push({
      key: 'months',
      current: metrics.months,
      required: requirements.minMonths,
      met: metrics.months >= requirements.minMonths,
    });
  }
  if (requirements.minRating !== null) {
    const average = metrics.rating.average ?? 0;
    items.push({
      key: 'rating',
      current: average,
      required: requirements.minRating,
      met: metrics.rating.count >= requirements.minRatedTrips && average >= requirements.minRating,
    });
  }
  return items;
}

export const meets = (requirements: DriverLevelRequirements, metrics: DriverMetrics): boolean =>
  progressFor(requirements, metrics).every((item) => item.met);

/** Why the driver is held on the lowest level, if so; suspension first, then payments. */
export function heldReason(metrics: DriverMetrics): DriverLevelHold | null {
  if (metrics.suspended) return 'suspended';
  if (metrics.lateOnPayments) return 'late';
  if (metrics.documentsOverdue) return 'documents';
  return null;
}

/**
 * The index of the highest level the driver meets, or null on an empty ladder. A driver suspended
 * for low ratings, late paying the platform or with an expired licence or medical certificate
 * stays on the lowest level: none of them can be waited out upstairs.
 */
export function levelIndexFor(
  ladder: DriverLevelRequirements[],
  metrics: DriverMetrics,
): number | null {
  if (!ladder.length) return null;
  if (heldReason(metrics)) return 0;
  let index = 0;
  ladder.forEach((requirements, i) => {
    if (meets(requirements, metrics)) index = i;
  });
  return index;
}

const MONTH_DAYS = 30.4375;

/**
 * When the driver could reach a level at their pace so far (ADR-308). Months are exact: from the
 * day they joined. Trips use the average per day since joining. Ratings cannot be predicted: the
 * level then says it depends on the passengers. Nothing is estimated while the driver is held
 * down (the hold has to be fixed first) or has no trips yet.
 */
export function projectNext(
  requirements: DriverLevelRequirements,
  metrics: DriverMetrics,
  today: string,
): DriverLevelProjection | null {
  const progress = progressFor(requirements, metrics);
  if (progress.every((p) => p.met)) return { estimatedOn: today, needsRatings: false };
  const needsRatings = progress.some((p) => p.key === 'rating' && !p.met);
  if (heldReason(metrics) || !metrics.joinedAt) return { estimatedOn: null, needsRatings };
  const joined = metrics.joinedAt.slice(0, 10);
  const daysSince = Math.max(
    1,
    Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${joined}T00:00:00Z`)) / 86_400_000),
  );
  let days = 0;
  for (const item of progress) {
    if (item.met || item.key === 'rating') continue;
    if (item.key === 'months') {
      const target = addDaysIso(joined, Math.ceil(item.required * MONTH_DAYS));
      days = Math.max(
        days,
        Math.round(
          (Date.parse(`${target}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
        ),
      );
    } else {
      if (metrics.trips <= 0) return { estimatedOn: null, needsRatings };
      const perDay = metrics.trips / daysSince;
      days = Math.max(days, Math.ceil((item.required - item.current) / perDay));
    }
  }
  return { estimatedOn: addDaysIso(today, Math.max(0, days)), needsRatings };
}

/**
 * The commission an independent driver pays on a level (ADR-308): the platform's rate minus the
 * level's discount in points, never below zero. Both are percentages with two decimals.
 */
export function discountedRate(rate: string, discount: string): string {
  const cents = Math.round(Number(rate) * 100) - Math.round(Number(discount) * 100);
  return (Math.max(0, cents) / 100).toFixed(2);
}

/**
 * A ladder is coherent when the first level asks for nothing (everyone starts there), names are
 * not repeated, and each level asks for at least as much as the one before.
 */
export function ladderProblem(
  levels: (DriverLevelRequirements & { name: string; commissionDiscount?: string })[],
): string | null {
  const first = levels[0];
  if (!first) return 'The ladder needs at least one level';
  if (first.minTrips || first.minMonths || first.minRating !== null) {
    return 'The first level must ask for nothing';
  }
  const names = new Set<string>();
  for (const [i, level] of levels.entries()) {
    const key = level.name.trim().toLowerCase();
    if (!key) return 'Every level needs a name';
    if (names.has(key)) return 'Level names must be different';
    names.add(key);
    const discount = Number(level.commissionDiscount ?? '0');
    if (!(discount >= 0 && discount <= MAX_LEVEL_COMMISSION_DISCOUNT)) {
      return `The commission discount must be between 0 and ${MAX_LEVEL_COMMISSION_DISCOUNT}`;
    }
    if (i === 0 && discount > 0) return 'The first level cannot give a commission discount';
    const earlier = levels[i - 1];
    if (earlier && discount < Number(earlier.commissionDiscount ?? '0')) {
      return 'A higher level cannot give a smaller commission discount';
    }
    if (level.minRating !== null && level.minRatedTrips < 1) {
      return 'A rating requirement needs at least one rated trip';
    }
    const before = levels[i - 1];
    if (before && (level.minTrips < before.minTrips || level.minMonths < before.minMonths)) {
      return 'Each level must ask for at least as many trips and months as the one before';
    }
    if (
      before?.minRating !== null &&
      before?.minRating !== undefined &&
      (level.minRating === null || level.minRating < before.minRating)
    ) {
      return 'A rating requirement cannot go down on a higher level';
    }
  }
  return null;
}

/**
 * Late on payments: owing the platform for longer than the grace days, with no payment confirmed
 * or reported inside that time. `owingSince` is when the hourly check first saw the debt.
 */
export function isLate(
  input: {
    punctualPayments: boolean;
    graceDays: number;
    owingSince: Date | null;
    lastPaymentAt: Date | null;
    paymentWaiting: boolean;
  },
  now: Date,
): boolean {
  if (!input.punctualPayments || !input.owingSince || input.paymentWaiting) return false;
  const limit = now.getTime() - input.graceDays * 86_400_000;
  if (input.owingSince.getTime() > limit) return false;
  return !input.lastPaymentAt || input.lastPaymentAt.getTime() <= limit;
}
