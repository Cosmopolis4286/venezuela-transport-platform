import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { TOURISM_GALLERY_MAX, type TourismItem } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import type { Readable } from 'node:stream';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { TourismService } from './tourism.service.js';
import { tourismItems, tourismPhotos } from './tourism.schema.js';

const MAX_BYTES = 3 * 1024 * 1024;

/** Photos uploaded for the offers' galleries: JPG or PNG, kept in the file storage (ADR-265). */
@Injectable()
export class TourismPhotosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly items: TourismService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /** Adds the photo to the end of the offer's gallery and returns the offer. */
  async upload(
    itemId: string,
    file: { buffer: Buffer; size: number } | undefined,
    auth: Authenticated,
    meta: RequestMeta,
    scope?: string,
  ): Promise<TourismItem> {
    const item = scope ? await this.items.getOf(scope, itemId) : await this.items.get(itemId);
    if (!file || file.size === 0) throw this.invalid();
    if (file.size > Math.min(this.config.get('FILE_UPLOAD_MAX_BYTES'), MAX_BYTES)) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'La foto supera el límite de 3 MB.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    if (item.gallery.length >= TOURISM_GALLERY_MAX) {
      throw ApiException.conflict(`La galería admite hasta ${TOURISM_GALLERY_MAX} fotos.`);
    }
    // Trust the file's own signature, never the client's MIME type or file name.
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') throw this.invalid();
    const id = randomUUID();
    const key = `tourism-photos/${itemId}/${id}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(key, file.buffer, contentType);
    try {
      await this.database.db.transaction(async (tx) => {
        await tx.insert(tourismPhotos).values({
          id,
          itemId,
          storageKey: key,
          contentType,
          uploadedBy: auth.user.id,
        });
        const [row] = await tx
          .select({ gallery: tourismItems.gallery })
          .from(tourismItems)
          .where(eq(tourismItems.id, itemId))
          .for('update');
        await tx
          .update(tourismItems)
          .set({ gallery: [...(row?.gallery ?? []), `/api/v1/tourism/photos/${id}`] })
          .where(eq(tourismItems.id, itemId));
      });
    } catch (error) {
      await this.storage.delete(key).catch(() => undefined);
      throw error;
    }
    await this.audit.record({
      action: 'tourism.photo_uploaded',
      actorUserId: auth.user.id,
      targetType: 'tourism_item',
      targetId: itemId,
      ip: meta.ip,
    });
    return this.items.get(itemId);
  }

  async file(id: string): Promise<{ stream: Readable; contentType: string }> {
    const [photo] = await this.database.db
      .select()
      .from(tourismPhotos)
      .where(eq(tourismPhotos.id, id));
    if (!photo) throw new ApiException('NOT_FOUND', 'Photo not found', HttpStatus.NOT_FOUND);
    return { stream: await this.storage.read(photo.storageKey), contentType: photo.contentType };
  }

  private invalid() {
    return new ApiException(
      'VALIDATION_FAILED',
      'Adjunta una foto JPG o PNG válida.',
      HttpStatus.BAD_REQUEST,
    );
  }
}
