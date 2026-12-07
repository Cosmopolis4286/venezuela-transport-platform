import {
  todayInVenezuela,
  type DocumentException,
  type DocumentExceptionState,
  type ExceptionableDocumentKind,
} from '@vtp/shared-types';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../../database/database.service.js';
import { vehicleDocuments, vehicles } from '../fleet/fleet.schema.js';
import {
  applicationDocuments,
  documentExceptions,
  type ApplicationRow,
} from './onboarding.schema.js';

type Db = Database | Transaction;

/** Marks the vehicle insurance row that stands for an exception, not for a real policy. */
export const INSURANCE_EXCEPTION_NOTE = 'Excepción temporal: sin póliza RCV verificada';

type ExceptionRow = typeof documentExceptions.$inferSelect;

export function stateOf(
  row: ExceptionRow,
  currentKinds: Set<string>,
  today: string,
): DocumentExceptionState {
  if (row.revokedAt) return 'revoked';
  if (currentKinds.has(row.kind)) return 'resolved';
  if (!row.acknowledgedAt) return row.expiresOn < today ? 'expired' : 'pending';
  return row.expiresOn < today ? 'expired' : 'active';
}

/** Kinds of the application's documents that are on file, not rejected and not expired. */
export async function currentKindsOf(
  db: Db,
  applicationId: string,
  today: string,
): Promise<Set<string>> {
  const rows = await db
    .select({
      kind: applicationDocuments.kind,
      status: applicationDocuments.status,
      expiresOn: applicationDocuments.expiresOn,
    })
    .from(applicationDocuments)
    .where(eq(applicationDocuments.applicationId, applicationId));
  return new Set(
    rows
      .filter((d) => d.status !== 'rejected' && (d.expiresOn === null || d.expiresOn >= today))
      .map((d) => d.kind),
  );
}

export async function exceptionsOf(
  db: Db,
  applicationId: string,
  today = todayInVenezuela(),
): Promise<DocumentException[]> {
  const rows = await db
    .select()
    .from(documentExceptions)
    .where(eq(documentExceptions.applicationId, applicationId))
    .orderBy(asc(documentExceptions.grantedAt));
  if (!rows.length) return [];
  const current = await currentKindsOf(db, applicationId, today);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as ExceptionableDocumentKind,
    reason: row.reason,
    expiresOn: row.expiresOn,
    state: stateOf(row, current, today),
    grantedAt: row.grantedAt.toISOString(),
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  }));
}

/** Kinds waived right now: confirmed by the driver, not revoked and not expired. */
export async function waivedKinds(
  db: Db,
  applicationId: string,
  today = todayInVenezuela(),
): Promise<Set<string>> {
  const all = await exceptionsOf(db, applicationId, today);
  return new Set(all.filter((e) => e.state === 'active').map((e) => e.kind));
}

/**
 * Drivers (approved applications) who cannot take rides because of their documents: the licence
 * or medical certificate expired with no exception, or an exception ended (term over or revoked)
 * and the document is still not on file (ADR-042, ADR-072).
 */
export function cannotDriveSql(today: string, userId?: string) {
  const mine = userId ? sql`and a.user_id = ${userId}` : sql``;
  return sql`
    select a.user_id as user_id
    from provider_applications a
    where a.status = 'approved' ${mine}
      and (
        exists (
          select 1 from provider_application_documents d
          where d.application_id = a.id
            and d.kind in ('driver_license', 'medical_certificate')
            and d.expires_on is not null and d.expires_on < ${today}
            and not exists (
              select 1 from document_exceptions e
              where e.application_id = a.id and e.kind = d.kind
                and e.acknowledged_at is not null and e.revoked_at is null
                and e.expires_on >= ${today}
            )
        )
        or exists (
          select 1 from document_exceptions e
          where e.application_id = a.id
            and e.acknowledged_at is not null
            and (e.revoked_at is not null or e.expires_on < ${today})
            and not exists (
              select 1 from provider_application_documents d
              where d.application_id = a.id and d.kind = e.kind
                and d.status <> 'rejected'
                and (d.expires_on is null or d.expires_on >= ${today})
            )
        )
      )`;
}

/**
 * An independent's vehicle takes rides only while its insurance row is current. While an RCV
 * exception is active that row carries the exception's last day, so the existing insurance gate
 * stops the vehicle by itself (ADR-072). A real policy is never overwritten.
 */
export async function syncInsuranceException(
  tx: Db,
  application: ApplicationRow,
  expiresOn: string | null,
): Promise<void> {
  if (!application.organizationId || !application.vehicle) return;
  const [vehicle] = await tx
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(
      and(
        eq(vehicles.organizationId, application.organizationId),
        eq(vehicles.plate, application.vehicle.plate),
        eq(vehicles.ownerUserId, application.userId),
      ),
    )
    .limit(1);
  if (!vehicle) return;
  const [row] = await tx
    .select()
    .from(vehicleDocuments)
    .where(and(eq(vehicleDocuments.vehicleId, vehicle.id), eq(vehicleDocuments.kind, 'insurance')));
  // A row with another note is a real policy.
  if (row && row.number !== INSURANCE_EXCEPTION_NOTE) return;
  const today = todayInVenezuela();
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  // Revoked or gone: the exception row expires yesterday, so rides stop.
  const value = expiresOn ?? yesterday.toISOString().slice(0, 10);
  if (!row && expiresOn === null) return;
  await tx
    .insert(vehicleDocuments)
    .values({
      vehicleId: vehicle.id,
      kind: 'insurance',
      number: INSURANCE_EXCEPTION_NOTE,
      expiresOn: value,
    })
    .onConflictDoUpdate({
      target: [vehicleDocuments.vehicleId, vehicleDocuments.kind],
      set: { expiresOn: value, number: INSURANCE_EXCEPTION_NOTE },
    });
}
