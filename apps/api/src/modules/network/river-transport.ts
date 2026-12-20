import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import type { DatabaseService } from '../../database/database.service.js';
import { platformSettings } from '../settlements/settlements.schema.js';

/** Whether boats may be offered (ADR-179); off until an administrator turns it on. */
export async function isRiverTransportEnabled(
  db: Pick<DatabaseService['db'], 'select'>,
): Promise<boolean> {
  const [row] = await db
    .select({ enabled: platformSettings.riverTransportEnabled })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1));
  return row?.enabled ?? false;
}

/** Refuses boat routes and vehicles while the switch is off. */
export async function assertRiverTransportEnabled(
  db: Pick<DatabaseService['db'], 'select'>,
): Promise<void> {
  if (!(await isRiverTransportEnabled(db))) {
    throw ApiException.conflict(
      'River transport is not active on the platform yet',
      'RIVER_TRANSPORT_DISABLED',
    );
  }
}
