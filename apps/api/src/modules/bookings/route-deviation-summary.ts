export interface RouteDeviationRecord {
  tripId: string;
  startedAt: Date;
  lastSeenAt: Date;
  endedAt: Date | null;
  maxMeters: number;
}

export interface RouteDeviationSummary {
  episodes: number;
  maxMeters: number;
  latest: {
    startedAt: string;
    lastSeenAt: string;
    endedAt: string | null;
  } | null;
}

/** Aggregates GPS deviation episodes without retaining or exposing precise coordinates. */
export function summarizeRouteDeviations(
  records: RouteDeviationRecord[],
): Map<string, RouteDeviationSummary> {
  const summaries = new Map<string, RouteDeviationSummary>();
  for (const record of records) {
    const summary = summaries.get(record.tripId) ?? {
      episodes: 0,
      maxMeters: 0,
      latest: null,
    };
    summary.episodes += 1;
    summary.maxMeters = Math.max(summary.maxMeters, record.maxMeters);
    if (!summary.latest || record.startedAt > new Date(summary.latest.startedAt)) {
      summary.latest = {
        startedAt: record.startedAt.toISOString(),
        lastSeenAt: record.lastSeenAt.toISOString(),
        endedAt: record.endedAt?.toISOString() ?? null,
      };
    }
    summaries.set(record.tripId, summary);
  }
  return summaries;
}
