import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { routeClosures } from './network.schema.js';

/**
 * The closed service dates (`YYYY-MM-DD`) of each schedule (ADR-085): the ones set for the whole
 * route plus the ones set for that schedule alone. From `fromDate` on, to keep it small.
 */
export async function closedDatesBySchedule(
  db: Database | Transaction,
  schedules: { id: string; routeId: string }[],
  fromDate: string,
  /** Last day to read (inclusive); without it, every closure from `fromDate` on. */
  toDate?: string,
): Promise<Map<string, Set<string>>> {
  const closed = new Map<string, Set<string>>(schedules.map((s) => [s.id, new Set<string>()]));
  const routeIds = [...new Set(schedules.map((s) => s.routeId))];
  if (!routeIds.length) return closed;
  const rows = await db
    .select({
      routeId: routeClosures.routeId,
      scheduleId: routeClosures.scheduleId,
      serviceDate: routeClosures.serviceDate,
    })
    .from(routeClosures)
    .where(
      and(
        inArray(routeClosures.routeId, routeIds),
        gte(routeClosures.serviceDate, fromDate),
        toDate ? lte(routeClosures.serviceDate, toDate) : undefined,
      ),
    );
  for (const schedule of schedules) {
    for (const row of rows) {
      if (row.routeId === schedule.routeId && (!row.scheduleId || row.scheduleId === schedule.id)) {
        closed.get(schedule.id)!.add(row.serviceDate);
      }
    }
  }
  return closed;
}

/** True when `serviceDate` is closed for the schedule (a single check, e.g. when booking). */
export async function isClosed(
  db: Database | Transaction,
  schedule: { id: string; routeId: string },
  serviceDate: string,
): Promise<boolean> {
  const rows = await db
    .select({ scheduleId: routeClosures.scheduleId })
    .from(routeClosures)
    .where(
      and(eq(routeClosures.routeId, schedule.routeId), eq(routeClosures.serviceDate, serviceDate)),
    );
  return rows.some((row) => !row.scheduleId || row.scheduleId === schedule.id);
}
