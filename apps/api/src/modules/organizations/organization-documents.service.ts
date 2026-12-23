import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  organizationDocumentsComplete,
  requiredOrganizationDocuments,
  type OrganizationDocument,
  type OrganizationDocumentKind,
  type OrganizationDocumentsResponse,
  type OrganizationType,
  type ReviewOrganizationDocumentRequest,
} from '@vtp/shared-types';
import { and, eq } from 'drizzle-orm';
import type { Readable } from 'node:stream';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { sanitizeFileName } from '../onboarding/validation.js';
import {
  organizationDocuments,
  organizations,
  type OrganizationDocumentRow,
} from './organizations.schema.js';

export interface UploadedOrganizationFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export interface OrganizationDocumentDownload {
  stream: Readable;
  contentType: string;
  fileName: string;
}

const badRequest = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
const notFound = () => new ApiException('NOT_FOUND', 'Document not found', HttpStatus.NOT_FOUND);

const toDto = (row: OrganizationDocumentRow): OrganizationDocument => ({
  id: row.id,
  kind: row.kind,
  fileName: row.fileName,
  contentType: row.contentType,
  sizeBytes: row.sizeBytes,
  expiresOn: row.expiresOn,
  status: row.status,
  rejectionReason: row.rejectionReason,
  uploadedAt: row.uploadedAt.toISOString(),
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
  erased: row.erasedAt !== null,
});

/** The papers an organization hands in to be affiliated, and their review by the platform (ADR-204). */
@Injectable()
export class OrganizationDocumentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Venezuelan calendar day, as the rest of the platform counts expiry. */
  private today(): string {
    return new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
  }

  private async organization(
    organizationId: string,
  ): Promise<{ id: string; type: OrganizationType; status: string }> {
    const [row] = await this.database.db
      .select({ id: organizations.id, type: organizations.type, status: organizations.status })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    if (!row) throw new ApiException('NOT_FOUND', 'Organization not found', HttpStatus.NOT_FOUND);
    return row;
  }

  async list(organizationId: string): Promise<OrganizationDocumentsResponse> {
    const organization = await this.organization(organizationId);
    const rows = await this.database.db
      .select()
      .from(organizationDocuments)
      .where(eq(organizationDocuments.organizationId, organizationId));
    const required = requiredOrganizationDocuments(organization.type);
    const documents = rows.map(toDto);
    return {
      required,
      documents,
      missing: required.filter((kind) => !documents.some((d) => d.kind === kind)),
      complete: organizationDocumentsComplete(organization.type, documents, this.today()),
    };
  }

  /** Stores (or replaces) one document; a replaced one goes back to review. */
  async upload(
    organizationId: string,
    kind: OrganizationDocumentKind,
    file: UploadedOrganizationFile | undefined,
    expiresOn: string | undefined,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<OrganizationDocumentsResponse> {
    const organization = await this.organization(organizationId);
    if (organization.status === 'rejected') {
      throw ApiException.conflict('This organization was rejected', 'ORGANIZATION_WRONG_STATUS');
    }
    if (!requiredOrganizationDocuments(organization.type).includes(kind)) {
      throw badRequest('This document is not required for this kind of organization');
    }
    if (!file || file.size === 0) throw badRequest('Attach a file in the "file" field');
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'The file is too large',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    // The detected signature decides, never the client's MIME type or file name.
    const contentType = detectDocumentType(file.buffer);
    if (!contentType) throw badRequest('Upload a JPG, PNG or PDF file');
    if (expiresOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) {
      throw badRequest('The expiry date must be YYYY-MM-DD');
    }
    if (expiresOn !== undefined && expiresOn <= this.today()) {
      throw badRequest('The document has already expired');
    }

    const storageKey = `organization-documents/${organizationId}/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    const [previous] = await this.database.db
      .select({ storageKey: organizationDocuments.storageKey })
      .from(organizationDocuments)
      .where(
        and(
          eq(organizationDocuments.organizationId, organizationId),
          eq(organizationDocuments.kind, kind),
        ),
      )
      .limit(1);
    const values = {
      storageKey,
      fileName: sanitizeFileName(file.originalname),
      contentType,
      sizeBytes: file.size,
      sha256: createHash('sha256').update(file.buffer).digest('hex'),
      expiresOn: expiresOn ?? null,
      status: 'pending' as const,
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      uploadedBy: actor.user.id,
      uploadedAt: new Date(),
      erasedAt: null,
    };
    try {
      await this.database.db
        .insert(organizationDocuments)
        .values({ organizationId, kind, ...values })
        .onConflictDoUpdate({
          target: [organizationDocuments.organizationId, organizationDocuments.kind],
          set: values,
        });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
    if (previous) await this.storage.delete(previous.storageKey).catch(() => undefined);
    await this.audit.record({
      action: 'organization.document_uploaded',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      // The hash identifies the copy without keeping it (a replaced file is deleted).
      metadata: { kind, sha256: values.sha256, fileName: values.fileName },
    });
    return this.list(organizationId);
  }

  async download(
    organizationId: string,
    documentId: string,
    actor: Authenticated,
    meta: RequestMeta,
    audited: boolean,
  ): Promise<OrganizationDocumentDownload> {
    const [row] = await this.database.db
      .select()
      .from(organizationDocuments)
      .where(
        and(
          eq(organizationDocuments.id, documentId),
          eq(organizationDocuments.organizationId, organizationId),
        ),
      )
      .limit(1);
    if (!row || row.erasedAt) throw notFound();
    if (audited) {
      // Platform staff reading a company's papers leave a trace.
      await this.audit.record({
        action: 'organization.document_viewed',
        actorUserId: actor.user.id,
        targetType: 'organization',
        targetId: organizationId,
        ip: meta.ip,
        metadata: { kind: row.kind },
      });
    }
    return {
      stream: await this.storage.read(row.storageKey),
      contentType: row.contentType,
      fileName: row.fileName,
    };
  }

  async review(
    organizationId: string,
    documentId: string,
    input: ReviewOrganizationDocumentRequest,
    reviewer: Authenticated,
    meta: RequestMeta,
  ): Promise<OrganizationDocumentsResponse> {
    const reason = input.reason?.trim() || null;
    if (input.decision === 'reject' && !reason) throw badRequest('Explain why it is rejected');
    const [updated] = await this.database.db
      .update(organizationDocuments)
      .set({
        status: input.decision === 'accept' ? 'accepted' : 'rejected',
        rejectionReason: input.decision === 'reject' ? reason : null,
        reviewedBy: reviewer.user.id,
        reviewedAt: new Date(),
      })
      .where(
        and(
          eq(organizationDocuments.id, documentId),
          eq(organizationDocuments.organizationId, organizationId),
        ),
      )
      .returning({ kind: organizationDocuments.kind });
    if (!updated) throw notFound();
    await this.audit.record({
      action: `organization.document_${input.decision === 'accept' ? 'accepted' : 'rejected'}`,
      actorUserId: reviewer.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
      metadata: { kind: updated.kind },
    });
    return this.list(organizationId);
  }

  /**
   * Approval asks for every required document, accepted and current, when
   * `ORGANIZATION_DOCUMENTS_REQUIRED` is on.
   */
  async assertCompleteForApproval(organizationId: string): Promise<void> {
    if (!this.config.get('ORGANIZATION_DOCUMENTS_REQUIRED')) return;
    const { complete } = await this.list(organizationId);
    if (!complete) {
      throw ApiException.conflict(
        'The organization documents are incomplete',
        'ORGANIZATION_DOCUMENTS_INCOMPLETE',
      );
    }
  }
}
