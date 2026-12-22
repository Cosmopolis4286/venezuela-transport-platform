import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from './organizations.schema.js';

export interface OrganizationBrandLogoFile {
  stream: Readable;
  contentType: 'image/jpeg' | 'image/png';
}

interface UploadedBrandLogo {
  buffer: Buffer;
  size: number;
}

const invalidLogo = () =>
  new ApiException(
    'VALIDATION_FAILED',
    'Adjunta un logo JPG o PNG válido.',
    HttpStatus.BAD_REQUEST,
  );

@Injectable()
export class OrganizationBrandLogosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async upload(
    organizationId: string,
    actor: Authenticated,
    file: UploadedBrandLogo | undefined,
    meta: RequestMeta,
  ): Promise<{ brandLogoUrl: string }> {
    if (!file || file.size === 0) throw invalidLogo();
    if (file.size > Math.min(this.config.get('FILE_UPLOAD_MAX_BYTES'), 2 * 1024 * 1024)) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'El logo supera el límite de 2 MB.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    // Trust the detected file signature, never the client-provided MIME type or filename.
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') throw invalidLogo();

    const key =
      'organization-brand-logos/' +
      organizationId +
      '/' +
      randomUUID() +
      '.' +
      EXTENSION_FOR[contentType];
    await this.storage.put(key, file.buffer, contentType);
    const [previous] = await this.database.db
      .select({ key: organizations.brandLogoKey })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    const [updated] = await this.database.db
      .update(organizations)
      .set({
        brandLogoKey: key,
        brandLogoContentType: contentType,
        brandLogoUpdatedAt: new Date(),
      })
      .where(eq(organizations.id, organizationId))
      .returning({ id: organizations.id });
    if (!updated) {
      await this.storage.delete(key).catch(() => undefined);
      throw new ApiException('NOT_FOUND', 'Organización no encontrada.', HttpStatus.NOT_FOUND);
    }
    if (previous?.key) await this.storage.delete(previous.key).catch(() => undefined);
    await this.audit.record({
      action: 'organization.brand_logo_updated',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
    });
    return { brandLogoUrl: `/api/v1/organizations/${organizationId}/brand-logo/file` };
  }

  async remove(
    organizationId: string,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<{ brandLogoUrl: null }> {
    const [previous] = await this.database.db
      .select({ key: organizations.brandLogoKey })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    const [updated] = await this.database.db
      .update(organizations)
      .set({
        brandLogoKey: null,
        brandLogoContentType: null,
        brandLogoUpdatedAt: null,
      })
      .where(eq(organizations.id, organizationId))
      .returning({ id: organizations.id });
    if (!updated) {
      throw new ApiException('NOT_FOUND', 'Organización no encontrada.', HttpStatus.NOT_FOUND);
    }
    if (previous?.key) await this.storage.delete(previous.key).catch(() => undefined);
    await this.audit.record({
      action: 'organization.brand_logo_removed',
      actorUserId: actor.user.id,
      targetType: 'organization',
      targetId: organizationId,
      ip: meta.ip,
    });
    return { brandLogoUrl: null };
  }

  async file(organizationId: string): Promise<OrganizationBrandLogoFile> {
    const [organization] = await this.database.db
      .select({
        key: organizations.brandLogoKey,
        contentType: organizations.brandLogoContentType,
        status: organizations.status,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    if (
      !organization ||
      !['active', 'pending_review'].includes(organization.status) ||
      !organization.key ||
      (organization.contentType !== 'image/jpeg' && organization.contentType !== 'image/png')
    ) {
      throw new ApiException('NOT_FOUND', 'Logo no encontrado.', HttpStatus.NOT_FOUND);
    }
    return {
      stream: await this.storage.read(organization.key),
      contentType: organization.contentType,
    };
  }
}
