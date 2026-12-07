import {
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

/**
 * The index of the highest level the driver meets, or null on an empty ladder. A driver suspended
 * for low ratings, or late paying the platform, stays on the lowest level: neither can be waited
 * out upstairs.
 */
export function levelIndexFor(
  ladder: DriverLevelRequirements[],
  metrics: DriverMetrics,
): number | null {
  if (!ladder.length) return null;
  if (metrics.suspended || metrics.lateOnPayments) return 0;
  let index = 0;
  ladder.forEach((requirements, i) => {
    if (meets(requirements, metrics)) index = i;
  });
  return index;
}

/**
 * A ladder is coherent when the first level asks for nothing (everyone starts there), names are
 * not repeated, and each level asks for at least as much as the one before.
 */
export function ladderProblem(
  levels: (DriverLevelRequirements & { name: string })[],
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
