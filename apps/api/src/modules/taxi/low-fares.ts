import { LOW_FARE_MIN_RIDES, LOW_FARE_RATIO } from '@vtp/shared-types';

export interface FareSample {
  rideId: string;
  terminalStopId: string;
  currency: string;
  amount: number;
  driverUserId: string;
  completedAt: Date;
}

export interface LowFare extends FareSample {
  median: number;
  rides: number;
}

const median = (sorted: number[]): number => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/**
 * Rides whose fare is below `LOW_FARE_RATIO` of the median of their terminal and currency, once
 * that group has `LOW_FARE_MIN_RIDES` rides; newest first. Pure: the service reads the rides.
 */
export function lowFares(samples: FareSample[]): LowFare[] {
  const groups = new Map<string, FareSample[]>();
  for (const sample of samples) {
    const key = `${sample.terminalStopId}|${sample.currency}`;
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const flagged: LowFare[] = [];
  for (const group of groups.values()) {
    if (group.length < LOW_FARE_MIN_RIDES) continue;
    const usual = median(group.map((s) => s.amount).sort((a, b) => a - b));
    for (const sample of group) {
      if (sample.amount < usual * LOW_FARE_RATIO) {
        flagged.push({ ...sample, median: usual, rides: group.length });
      }
    }
  }
  return flagged.sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());
}
