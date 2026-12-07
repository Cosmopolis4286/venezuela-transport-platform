import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DOCUMENT_EXCEPTION_CEILING_DAYS,
  DOCUMENT_EXCEPTION_REASON_MAX,
  DOCUMENT_EXCEPTION_REASON_MIN,
  isExceptionableDocument,
  requiredDocuments,
  todayInVenezuela,
  type DocumentException,
  type DocumentExceptionRule,
  type ExceptionableDocumentKind,
  type GrantDocumentExceptionRequest,
} from '@vtp/shared-types';
import { and, asc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { currentKindsOf, exceptionsOf, syncInsuranceException } from './document-exceptions.js';
import {
  applications,
  documentExceptionRules,
  documentExceptions,
  type ApplicationRow,
} from './onboarding.schema.js';

const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Not found', HttpStatus.NOT_FOUND);

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Temporary exceptions to a required document (ADR-072): which kinds and for how long is set by a
 * platform admin; staff grant one per application; the driver confirms the conditions; it ends
 * by itself. Nothing here weakens the rules of the vehicle or the driver's presence: those read
 * the exception's last day like any other expiry date.
 */
@Injectable()
export class DocumentExceptionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async rules(): Promise<DocumentExceptionRule[]> {
    const rows = await this.database.db
      .select()
      .from(documentExceptionRules)
      .orderBy(asc(documentExceptionRules.kind));
    return rows.map((r) => ({
      kind: r.kind as ExceptionableDocumentKind,
      maxDays: r.maxDays,
    }));
  }

  /** Replaces the rules; an empty list turns exceptions off. */
  async setRules(
    admin: Authenticated,
    rules: DocumentExceptionRule[],
    meta: RequestMeta,
  ): Promise<DocumentExceptionRule[]> {
    const seen = new Set<string>();
    for (const rule of rules) {
      if (!isExceptionableDocument(rule.kind)) {
        throw invalid(`The ${rule.kind} cannot be waived`);
      }
      if (seen.has(rule.kind)) throw invalid(`Duplicated rule for ${rule.kind}`);
      seen.add(rule.kind);
      if (
        !Number.isInteger(rule.maxDays) ||
        rule.maxDays < 1 ||
        rule.maxDays > DOCUMENT_EXCEPTION_CEILING_DAYS
      ) {
        throw invalid(`maxDays must be from 1 to ${DOCUMENT_EXCEPTION_CEILING_DAYS}`);
      }
    }
    const before = await this.rules();
    await this.database.db.transaction(async (tx) => {
      await tx.delete(documentExceptionRules);
      if (rules.length) {
        await tx
          .insert(documentExceptionRules)
          .values(
            rules.map((r) => ({ kind: r.kind, maxDays: r.maxDays, updatedBy: admin.user.id })),
          );
      }
    });
    await this.audit.record({
      action: 'document_exception_rules.updated',
      actorUserId: admin.user.id,
      targetType: 'platform',
      targetId: 'document_exception_rules',
      ip: meta.ip,
      metadata: { before, after: rules },
    });
    return this.rules();
  }

  async list(applicationId: string): Promise<DocumentException[]> {
    return exceptionsOf(this.database.db, applicationId);
  }

  async grant(
    reviewer: Authenticated,
    applicationId: string,
    input: GrantDocumentExceptionRequest,
    meta: RequestMeta,
  ): Promise<DocumentException[]> {
    const reason = input.reason?.trim() ?? '';
    if (
      reason.length < DOCUMENT_EXCEPTION_REASON_MIN ||
      reason.length > DOCUMENT_EXCEPTION_REASON_MAX
    ) {
      throw invalid(
        `Explain the reason (${DOCUMENT_EXCEPTION_REASON_MIN} to ${DOCUMENT_EXCEPTION_REASON_MAX} characters)`,
      );
    }
    if (!Number.isInteger(input.days) || input.days < 1) throw invalid('days must be at least 1');
    const application = await this.application(applicationId);
    if (application.status === 'rejected') {
      throw ApiException.conflict(
        'A rejected application has no exceptions',
        'APPLICATION_WRONG_STATUS',
      );
    }
    const [rule] = await this.database.db
      .select()
      .from(documentExceptionRules)
      .where(eq(documentExceptionRules.kind, input.kind));
    if (!rule || !isExceptionableDocument(input.kind)) {
      throw ApiException.conflict(
        'Exceptions are not allowed for that document',
        'DOCUMENT_EXCEPTION_NOT_ALLOWED',
      );
    }
    if (input.days > rule.maxDays) {
      throw ApiException.conflict(
        `The rule allows at most ${rule.maxDays} days`,
        'DOCUMENT_EXCEPTION_TOO_LONG',
      );
    }
    const required = requiredDocuments(application.desiredRole, application.providesVehicle);
    const today = todayInVenezuela();
    const existing = await exceptionsOf(this.database.db, applicationId, today);
    if (existing.some((e) => e.kind === input.kind)) {
      throw ApiException.conflict(
        'This application already had an exception for that document',
        'DOCUMENT_EXCEPTION_EXISTS',
      );
    }
    // Needed only if the document is required and not already on file and current.
    const current = await currentKindsOf(this.database.db, applicationId, today);
    if (!required.includes(input.kind) || current.has(input.kind)) {
      throw ApiException.conflict(
        'That document is not required for this application',
        'DOCUMENT_EXCEPTION_UNNEEDED',
      );
    }
    const expiresOn = addDays(today, input.days);
    const [created] = await this.database.db
      .insert(documentExceptions)
      .values({
        applicationId,
        kind: input.kind,
        reason,
        expiresOn,
        grantedBy: reviewer.user.id,
      })
      .onConflictDoNothing()
      .returning({ id: documentExceptions.id });
    if (!created) {
      throw ApiException.conflict(
        'This application already had an exception for that document',
        'DOCUMENT_EXCEPTION_EXISTS',
      );
    }
    await this.audit.record({
      action: 'application.exception_granted',
      actorUserId: reviewer.user.id,
      targetType: 'application',
      targetId: applicationId,
      ip: meta.ip,
      metadata: { kind: input.kind, days: input.days, expiresOn, reason },
    });
    return this.list(applicationId);
  }

  /** The driver confirms they read the conditions; from then on the exception counts. */
  async acknowledge(
    auth: Authenticated,
    exceptionId: string,
    meta: RequestMeta,
  ): Promise<DocumentException[]> {
    const [row] = await this.database.db
      .select({ exception: documentExceptions, application: applications })
      .from(documentExceptions)
      .innerJoin(applications, eq(applications.id, documentExceptions.applicationId))
      .where(and(eq(documentExceptions.id, exceptionId), eq(applications.userId, auth.user.id)));
    if (!row) throw notFound();
    const today = todayInVenezuela();
    if (row.exception.revokedAt || row.exception.expiresOn < today) {
      throw ApiException.conflict(
        'This exception is no longer valid',
        'DOCUMENT_EXCEPTION_NOT_ALLOWED',
      );
    }
    if (!row.exception.acknowledgedAt) {
      await this.database.db.transaction(async (tx) => {
        await tx
          .update(documentExceptions)
          .set({ acknowledgedAt: new Date() })
          .where(eq(documentExceptions.id, exceptionId));
        if (row.exception.kind === 'liability_insurance' && row.application.status === 'approved') {
          await syncInsuranceException(tx, row.application, row.exception.expiresOn);
        }
      });
      await this.audit.record({
        action: 'application.exception_acknowledged',
        actorUserId: auth.user.id,
        targetType: 'application',
        targetId: row.application.id,
        ip: meta.ip,
        metadata: { kind: row.exception.kind },
      });
    }
    return this.list(row.application.id);
  }

  async revoke(
    reviewer: Authenticated,
    applicationId: string,
    exceptionId: string,
    meta: RequestMeta,
  ): Promise<DocumentException[]> {
    const application = await this.application(applicationId);
    const [row] = await this.database.db
      .select()
      .from(documentExceptions)
      .where(
        and(
          eq(documentExceptions.id, exceptionId),
          eq(documentExceptions.applicationId, applicationId),
        ),
      );
    if (!row) throw notFound();
    if (!row.revokedAt) {
      await this.database.db.transaction(async (tx) => {
        await tx
          .update(documentExceptions)
          .set({ revokedAt: new Date(), revokedBy: reviewer.user.id })
          .where(eq(documentExceptions.id, exceptionId));
        if (row.kind === 'liability_insurance' && application.status === 'approved') {
          // Rides stop: the vehicle's stand-in insurance expires yesterday.
          await syncInsuranceException(tx, application, null);
        }
      });
      await this.audit.record({
        action: 'application.exception_revoked',
        actorUserId: reviewer.user.id,
        targetType: 'application',
        targetId: applicationId,
        ip: meta.ip,
        metadata: { kind: row.kind },
      });
    }
    return this.list(applicationId);
  }

  private async application(applicationId: string): Promise<ApplicationRow> {
    const [row] = await this.database.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId));
    if (!row) throw notFound();
    return row;
  }
}
