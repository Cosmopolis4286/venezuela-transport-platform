import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  INSPECTION_MAX_PHOTOS,
  INSPECTION_PHOTO_WINDOW_MINUTES,
  type DocumentContentType,
} from '@vtp/shared-types';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import { vehicleInspectionPhotos, vehicleInspections } from './credentials.schema.js';

interface UploadedFile {
  buffer: Buffer;
  size: number;
}

export interface InspectionPhotoFile {
  stream: Readable;
  contentType: DocumentContentType;
}

const notFound = () => new ApiException('NOT_FOUND', 'Photo not found', HttpStatus.NOT_FOUND);

/**
 * Photos of a vehicle inspection (ADR-104). The inspection is a log that is never edited, so the
 * photos are sent right after it by the same inspector (a short window, a few photos); they are
 * read by whoever reads the vehicle's inspections, only inside the organization.
 */
@Injectable()
export class InspectionPhotosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async add(
    access: OrganizationAccess,
    inspectionId: string,
    inspectorUserId: string,
    file: UploadedFile | undefined,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<{ id: string }> {
    const [inspection] = await this.database.db
      .select()
      .from(vehicleInspections)
      .where(
        and(
          eq(vehicleInspections.id, inspectionId),
          eq(vehicleInspections.organizationId, access.organization.id),
        ),
      );
    if (!inspection) throw notFound();
    const open =
      inspection.inspectorUserId === inspectorUserId &&
      now.getTime() - inspection.createdAt.getTime() <= INSPECTION_PHOTO_WINDOW_MINUTES * 60_000;
    if (!open) {
      throw ApiException.conflict('Photos can no longer be added', 'INSPECTION_PHOTO_CLOSED');
    }
    if (!file || file.size === 0) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Attach a photo in the "file" field',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'The photo is too large',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    // By content, never by the name or the type the phone says.
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw new ApiException(
        'VALIDATION_FAILED',
        'Send a JPG or PNG photo',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [{ total }] = (await this.database.db
      .select({ total: count() })
      .from(vehicleInspectionPhotos)
      .where(eq(vehicleInspectionPhotos.inspectionId, inspectionId))) as [{ total: number }];
    if (total >= INSPECTION_MAX_PHOTOS) {
      throw ApiException.conflict('An inspection takes up to 4 photos', 'INSPECTION_PHOTO_LIMIT');
    }
    const storageKey = `inspection-photos/${access.organization.id}/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    const [created] = await this.database.db
      .insert(vehicleInspectionPhotos)
      .values({
        inspectionId,
        organizationId: access.organization.id,
        storageKey,
        contentType,
      })
      .returning({ id: vehicleInspectionPhotos.id });
    await this.audit.record({
      action: 'vehicle.inspection_photo_added',
      actorUserId: inspectorUserId,
      targetType: 'vehicle',
      targetId: inspection.vehicleId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id, inspectionId },
    });
    return { id: created!.id };
  }

  /** The image of one photo, if it belongs to this inspection and organization. */
  async file(
    access: OrganizationAccess,
    inspectionId: string,
    photoId: string,
  ): Promise<InspectionPhotoFile> {
    const [row] = await this.database.db
      .select()
      .from(vehicleInspectionPhotos)
      .where(
        and(
          eq(vehicleInspectionPhotos.id, photoId),
          eq(vehicleInspectionPhotos.inspectionId, inspectionId),
          eq(vehicleInspectionPhotos.organizationId, access.organization.id),
        ),
      );
    if (!row) throw notFound();
    return {
      stream: await this.storage.read(row.storageKey),
      contentType: row.contentType as DocumentContentType,
    };
  }

  /** Photo ids per inspection, oldest first. */
  async idsFor(inspectionIds: string[]): Promise<Map<string, string[]>> {
    const byInspection = new Map<string, string[]>();
    if (!inspectionIds.length) return byInspection;
    const rows = await this.database.db
      .select({
        id: vehicleInspectionPhotos.id,
        inspectionId: vehicleInspectionPhotos.inspectionId,
      })
      .from(vehicleInspectionPhotos)
      .where(inArray(vehicleInspectionPhotos.inspectionId, inspectionIds))
      .orderBy(asc(vehicleInspectionPhotos.createdAt));
    for (const row of rows) {
      byInspection.set(row.inspectionId, [...(byInspection.get(row.inspectionId) ?? []), row.id]);
    }
    return byInspection;
  }
}
