import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  BRAND_NAME_MAX,
  BRAND_TAGLINE_MAX,
  DEFAULT_BRAND,
  type SiteBrand,
  type UpdateSiteBrandRequest,
} from '@vtp/shared-types';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { detectDocumentType, EXTENSION_FOR } from '../../storage/file-type.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { siteBrand } from './site.schema.js';

const KEY = 'brand';

export interface LogoFile {
  stream: Readable;
  contentType: string;
}

const badRequest = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** The platform's name and logo, edited by the admin and read by every public screen (ADR-120). */
@Injectable()
export class BrandService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async get(): Promise<SiteBrand> {
    const [row] = await this.database.db.select().from(siteBrand).where(eq(siteBrand.key, KEY));
    if (!row) return DEFAULT_BRAND;
    return {
      name: row.name,
      tagline: row.tagline,
      // The stamp changes with every new logo, so browsers and the CDN never keep an old one.
      logoPath: row.logoKey ? `/site/brand/logo?v=${row.updatedAt.getTime()}` : null,
    };
  }

  async update(
    input: UpdateSiteBrandRequest,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<SiteBrand> {
    const name = clean(input.name, BRAND_NAME_MAX);
    if (!name) throw badRequest('Escribe el nombre de la marca.');
    const tagline = clean(input.tagline, BRAND_TAGLINE_MAX);
    const before = await this.get();
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(siteBrand)
        .values({ key: KEY, name, tagline })
        .onConflictDoUpdate({
          target: siteBrand.key,
          set: { name, tagline, updatedAt: new Date() },
        });
      await recordChanges(tx, {
        entity: 'site_content',
        userId: auth.user.id,
        changes: [
          { key: 'brand.name', from: before.name, to: name },
          { key: 'brand.tagline', from: before.tagline, to: tagline },
        ],
      });
    });
    await this.audit.record({
      action: 'site.brand_updated',
      actorUserId: auth.user.id,
      targetType: 'site',
      ip: meta.ip,
    });
    return this.get();
  }

  /** JPG or PNG, checked by content (SVG is refused: it can carry scripts). */
  async setLogo(
    file: { buffer: Buffer; size: number } | undefined,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<SiteBrand> {
    if (!file || file.size === 0) throw badRequest('Adjunta el logo en el campo "file".');
    if (file.size > this.config.get('FILE_UPLOAD_MAX_BYTES')) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        'El logo es demasiado grande.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const contentType = detectDocumentType(file.buffer);
    if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
      throw badRequest('Envía el logo en JPG o PNG.');
    }
    const logoKey = `brand/${randomUUID()}.${EXTENSION_FOR[contentType]}`;
    await this.storage.put(logoKey, file.buffer, contentType);
    const [old] = await this.database.db.select().from(siteBrand).where(eq(siteBrand.key, KEY));
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(siteBrand)
        .values({
          key: KEY,
          name: old?.name ?? DEFAULT_BRAND.name,
          tagline: old?.tagline ?? DEFAULT_BRAND.tagline,
          logoKey,
          logoContentType: contentType,
        })
        .onConflictDoUpdate({
          target: siteBrand.key,
          set: { logoKey, logoContentType: contentType, updatedAt: new Date() },
        });
      await recordChanges(tx, {
        entity: 'site_content',
        userId: auth.user.id,
        changes: [{ key: 'brand.logo', from: old?.logoKey ?? null, to: logoKey }],
      });
    });
    if (old?.logoKey) await this.storage.delete(old.logoKey).catch(() => undefined);
    await this.audit.record({
      action: 'site.brand_logo_set',
      actorUserId: auth.user.id,
      targetType: 'site',
      ip: meta.ip,
    });
    return this.get();
  }

  async removeLogo(auth: Authenticated, meta: RequestMeta): Promise<SiteBrand> {
    const [old] = await this.database.db.select().from(siteBrand).where(eq(siteBrand.key, KEY));
    if (!old?.logoKey) return this.get();
    await this.database.db.transaction(async (tx) => {
      await tx
        .update(siteBrand)
        .set({ logoKey: null, logoContentType: null, updatedAt: new Date() })
        .where(eq(siteBrand.key, KEY));
      await recordChanges(tx, {
        entity: 'site_content',
        userId: auth.user.id,
        changes: [{ key: 'brand.logo', from: old.logoKey, to: null }],
      });
    });
    await this.storage.delete(old.logoKey).catch(() => undefined);
    await this.audit.record({
      action: 'site.brand_logo_removed',
      actorUserId: auth.user.id,
      targetType: 'site',
      ip: meta.ip,
    });
    return this.get();
  }

  /** The logo for the public site and the emails; null while none was uploaded. */
  async logoFile(): Promise<LogoFile | null> {
    const [row] = await this.database.db.select().from(siteBrand).where(eq(siteBrand.key, KEY));
    if (!row?.logoKey || !row.logoContentType) return null;
    return { stream: await this.storage.read(row.logoKey), contentType: row.logoContentType };
  }
}
