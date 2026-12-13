import { index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { auditEvents } from '../audit/audit.schema.js';
import { users } from '../identity/identity.schema.js';
import { bookingPassengers } from './bookings.schema.js';

/**
 * Idempotency keys for rejected offline boardings. A separate table preserves historical audit
 * events while making concurrent retries safe at the database boundary.
 */
export const offlineIncidentReports = pgTable(
  'offline_incident_reports',
  {
    actorUserId: uuid().notNull().references(() => users.id, { onDelete: 'restrict' }),
    passengerId: uuid()
      .notNull()
      .references(() => bookingPassengers.id, { onDelete: 'restrict' }),
    assignedDriverUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: 'offline_incident_reports_pk',
      columns: [t.actorUserId, t.passengerId, t.assignedDriverUserId],
    }),
    index('offline_incident_reports_created_idx').on(t.createdAt),
  ],
);

/** A single administrative decision may be claimed for each incident, even under concurrency. */
export const offlineIncidentReviews = pgTable('offline_incident_reviews', {
  incidentId: uuid()
    .primaryKey()
    .references(() => auditEvents.id, { onDelete: 'restrict' }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
