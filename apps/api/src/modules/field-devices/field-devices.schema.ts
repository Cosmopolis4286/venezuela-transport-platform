import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { FieldDeviceStatus } from '@vtp/shared-types';
import { timestamps, users } from '../identity/identity.schema.js';

/**
 * The phones an account scans tickets with (ADR-192). `device_id` is a random id the app keeps in
 * secure storage, so a stolen token alone cannot pass as a known phone. One row per account and
 * installation; the status decides what its offline boardings become when they sync.
 */
export const fieldDevices = pgTable(
  'field_devices',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: text().notNull(),
    label: text(),
    status: text().$type<FieldDeviceStatus>().notNull(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    decidedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('field_devices_user_device_key').on(t.userId, t.deviceId),
    index('field_devices_user_idx').on(t.userId),
  ],
);

export type FieldDeviceRow = typeof fieldDevices.$inferSelect;
