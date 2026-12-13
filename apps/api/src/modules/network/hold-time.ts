import { eq } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { operatingZones, stops } from './network.schema.js';

/**
 * Minutes a held seat waits for payment for a trip boarding at `stopId`: the zone's setting
 * (ADR-094), else the platform default (`BOOKING_HOLD_MINUTES`).
 */
export async function holdMinutesFor(
  db: Database | Transaction,
  stopId: string,
  fallback: number,
): Promise<number> {
  const [zone] = await db
    .select({ minutes: operatingZones.holdMinutes })
    .from(stops)
    .innerJoin(operatingZones, eq(operatingZones.id, stops.zoneId))
    .where(eq(stops.id, stopId));
  return zone?.minutes ?? fallback;
}
