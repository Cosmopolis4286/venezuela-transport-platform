import { todayInVenezuela } from '@vtp/shared-types';
import type { Database } from '../../database/database.service.js';
import { cannotDriveSql } from './document-exceptions.js';

/**
 * Whether the driver's licence or medical certificate, in an approved application, expired with
 * no exception, or a temporary exception ended and the document is still missing (ADR-042,
 * ADR-072). Drivers who joined a line by invitation have no application and are not checked.
 */
export async function drivingDocumentsExpired(db: Database, userId: string): Promise<boolean> {
  const result = await db.execute(cannotDriveSql(todayInVenezuela(), userId));
  return result.rows.length > 0;
}
