import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { UserProfile } from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import type { Readable } from 'node:stream';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import { users } from './identity.schema.js';
import { UsersService } from './users.service.js';

export interface ProfilePhotoFile {
  stream: Readable;
  contentType: 'image/jpeg' | 'image/png';
}

interface UploadedProfilePhoto {
  buffer: Buffer;
  size: number;
}

const invalidPhoto = () =>
  new ApiException(
    'VALIDATION_FAILED',
    'Adjunta una foto JPG o PNG válida.',
    HttpStatus.BAD_REQUEST,
  );

@Injectable()
export class ProfilePhotosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly usersService: UsersService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async upload(
    userId: string,
    file: UploadedProfilePhoto | undefined,
    ip?: string | null,
  ): Promise<UserProfile> {
    if (!file || file.size === 0) throw invalidPhoto();
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'La foto supera el tamaño permitido.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') throw invalidPhoto();

    const storageKey =
      'profile-photos/' + userId + '/' + randomUUID() + '.' + EXTENSION_FOR[contentType];
    await this.storage.put(storageKey, file.buffer, contentType);
    const [previous] = await this.database.db
      .select({ key: users.profilePhotoKey })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const [updated] = await this.database.db
      .update(users)
      .set({
        profilePhotoKey: storageKey,
        profilePhotoContentType: contentType,
        profilePhotoUpdatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    if (!updated) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    }
    // The new object is private; the old object is removed after the DB points to the new one.
    if (previous?.key && previous.key !== storageKey)
      await this.storage.delete(previous.key).catch(() => undefined);
    await this.audit.record({
      action: 'user.profile_photo_updated',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ip,
    });
    return this.usersService.toProfile(updated);
  }

  async remove(userId: string, ip?: string | null): Promise<UserProfile> {
    const [previous] = await this.database.db
      .select({ key: users.profilePhotoKey })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const [updated] = await this.database.db
      .update(users)
      .set({ profilePhotoKey: null, profilePhotoContentType: null, profilePhotoUpdatedAt: null })
      .where(eq(users.id, userId))
      .returning();
    if (!updated) throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    if (previous?.key) await this.storage.delete(previous.key).catch(() => undefined);
    await this.audit.record({
      action: 'user.profile_photo_removed',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ip,
    });
    return this.usersService.toProfile(updated);
  }

  async file(userId: string): Promise<ProfilePhotoFile> {
    const [user] = await this.database.db
      .select({
        key: users.profilePhotoKey,
        contentType: users.profilePhotoContentType,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user?.key || (user.contentType !== 'image/jpeg' && user.contentType !== 'image/png')) {
      throw new ApiException('NOT_FOUND', 'Photo not found', HttpStatus.NOT_FOUND);
    }
    return { stream: await this.storage.read(user.key), contentType: user.contentType };
  }
}
