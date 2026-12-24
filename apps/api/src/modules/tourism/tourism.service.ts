import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  LOCALES,
  tourismImage,
  TOURISM_BODY_MAX,
  TOURISM_GALLERY_MAX,
  TOURISM_LIST_MAX,
  TOURISM_POLICY_MAX,
  tourismCode,
  TOURISM_SUMMARY_MAX,
  TOURISM_TITLE_MAX,
  type SaveTourismItemRequest,
  type TourismItem,
  type TourismKind,
  type TourismText,
} from '@vtp/shared-types';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { tourismItems, tourismPhotos } from './tourism.schema.js';

const clip = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\r\n/g, '\n').trim().slice(0, max);
  return text || undefined;
};

const isUnique = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (('code' in error && (error as { code?: string }).code === '23505') ||
    ('cause' in error && (error as { cause?: { code?: string } }).cause?.code === '23505'));

type Row = typeof tourismItems.$inferSelect;

const view = (row: Row, operator: TourismItem['operator'] = null): TourismItem => ({
  id: row.id,
  slug: row.slug,
  kind: row.kind,
  published: row.published,
  featured: row.featured,
  position: row.position,
  city: row.city,
  state: row.state,
  priceFrom: row.priceFrom,
  durationLabel: row.durationLabel,
  gallery: row.gallery,
  code: tourismCode(row.id),
  content: row.content,
  operator,
  updatedAt: row.updatedAt.toISOString(),
});

/** Tourism offers: the public reads published ones, platform admins manage all (ADR-117). */
@Injectable()
export class TourismService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  /**
   * Deletes the uploaded photos an offer no longer uses (taken out of its gallery or its cover
   * fields): the file and its row (ADR-268). `keep` is what the offer still shows.
   */
  private async dropUnusedPhotos(itemId: string, keep: string[]): Promise<void> {
    const used = new Set(keep);
    const photos = await this.database.db
      .select()
      .from(tourismPhotos)
      .where(eq(tourismPhotos.itemId, itemId));
    for (const photo of photos) {
      if (used.has(`/api/v1/tourism/photos/${photo.id}`)) continue;
      await this.database.db.delete(tourismPhotos).where(eq(tourismPhotos.id, photo.id));
      await this.storage.delete(photo.storageKey).catch(() => undefined);
    }
  }

  async listPublic(kind?: TourismKind): Promise<TourismItem[]> {
    const rows = await this.database.db
      .select()
      .from(tourismItems)
      .where(
        kind
          ? and(eq(tourismItems.published, true), eq(tourismItems.kind, kind))
          : eq(tourismItems.published, true),
      )
      .orderBy(desc(tourismItems.featured), asc(tourismItems.position), asc(tourismItems.slug))
      .limit(200);
    return this.withOperators(rows);
  }

  async getPublic(slug: string): Promise<TourismItem> {
    const [row] = await this.database.db
      .select()
      .from(tourismItems)
      .where(and(eq(tourismItems.slug, slug), eq(tourismItems.published, true)));
    if (!row) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    return (await this.withOperators([row]))[0]!;
  }

  /** The operators' names, for the rows that have one. */
  private async withOperators(rows: Row[]): Promise<TourismItem[]> {
    const ids = [...new Set(rows.map((r) => r.organizationId).filter((id): id is string => !!id))];
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const found = await this.database.db
        .select({
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
        })
        .from(organizations)
        .where(inArray(organizations.id, ids));
      for (const org of found) names.set(org.id, org.tradeName ?? org.legalName);
    }
    return rows.map((row) =>
      view(
        row,
        row.organizationId
          ? { id: row.organizationId, name: names.get(row.organizationId) ?? '' }
          : null,
      ),
    );
  }

  async listAll(): Promise<TourismItem[]> {
    const rows = await this.database.db
      .select()
      .from(tourismItems)
      .orderBy(asc(tourismItems.kind), asc(tourismItems.position), asc(tourismItems.slug));
    return this.withOperators(rows);
  }

  /** The offers of one operator. */
  async listOf(organizationId: string): Promise<TourismItem[]> {
    const rows = await this.database.db
      .select()
      .from(tourismItems)
      .where(eq(tourismItems.organizationId, organizationId))
      .orderBy(asc(tourismItems.position), asc(tourismItems.slug));
    return this.withOperators(rows);
  }

  async get(id: string): Promise<TourismItem> {
    const [row] = await this.database.db.select().from(tourismItems).where(eq(tourismItems.id, id));
    if (!row) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    return (await this.withOperators([row]))[0]!;
  }

  /** An offer of `organizationId`; any other is «not found» for it. */
  async getOf(organizationId: string, id: string): Promise<TourismItem> {
    const item = await this.get(id);
    if (item.operator?.id !== organizationId) {
      throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    }
    return item;
  }

  private clean(input: SaveTourismItemRequest) {
    const content: Record<string, TourismText> = {};
    for (const locale of LOCALES) {
      const raw = input.content?.[locale];
      const text: TourismText = {};
      const title = clip(raw?.title, TOURISM_TITLE_MAX);
      const summary = clip(raw?.summary, TOURISM_SUMMARY_MAX);
      const body = clip(raw?.body, TOURISM_BODY_MAX);
      const includes = clip(raw?.includes, TOURISM_LIST_MAX);
      const excludes = clip(raw?.excludes, TOURISM_LIST_MAX);
      const cancellation = clip(raw?.cancellation, TOURISM_POLICY_MAX);
      if (title) text.title = title;
      if (summary) text.summary = summary;
      if (body) text.body = body;
      if (includes) text.includes = includes;
      if (excludes) text.excludes = excludes;
      if (cancellation) text.cancellation = cancellation;
      const image = tourismImage(raw?.image);
      if (image) text.image = image;
      if (Object.keys(text).length > 0) content[locale] = text;
    }
    if (!content.es?.title) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'El título en español es obligatorio.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const gallery = [
      ...new Set(
        (Array.isArray(input.gallery) ? input.gallery : [])
          .map((url) => tourismImage(url))
          .filter((url): url is string => url !== null),
      ),
    ].slice(0, TOURISM_GALLERY_MAX);
    return {
      slug: input.slug,
      kind: input.kind,
      published: input.published,
      featured: input.featured,
      position: input.position,
      city: input.city.trim(),
      state: input.state.trim(),
      priceFrom: input.priceFrom ? Number(input.priceFrom).toFixed(2) : null,
      durationLabel: input.durationLabel?.trim() || null,
      gallery,
      content,
    };
  }

  /**
   * `organizationId`: an operator saving its own offer. It never publishes or features it:
   * the platform reviews first (ADR-261), so those stay as they were (hidden when new).
   */
  async create(
    input: SaveTourismItemRequest,
    auth: Authenticated,
    meta: RequestMeta,
    organizationId?: string,
  ) {
    const values = organizationId
      ? { ...this.clean(input), published: false, featured: false, position: 100 }
      : this.clean(input);
    try {
      const [row] = await this.database.db
        .insert(tourismItems)
        .values({ ...values, createdBy: auth.user.id, organizationId: organizationId ?? null })
        .returning();
      await this.audit.record({
        action: 'tourism.created',
        actorUserId: auth.user.id,
        targetType: 'tourism_item',
        targetId: row!.id,
        ip: meta.ip,
      });
      return (await this.withOperators([row!]))[0]!;
    } catch (error) {
      if (isUnique(error)) throw this.slugTaken();
      throw error;
    }
  }

  async update(
    id: string,
    input: SaveTourismItemRequest,
    auth: Authenticated,
    meta: RequestMeta,
    organizationId?: string,
  ) {
    const before = organizationId ? await this.getOf(organizationId, id) : await this.get(id);
    const values = organizationId
      ? {
          ...this.clean(input),
          published: before.published,
          featured: before.featured,
          position: before.position,
        }
      : this.clean(input);
    try {
      const row = await this.database.db.transaction(async (tx) => {
        const [saved] = await tx
          .update(tourismItems)
          .set(values)
          .where(eq(tourismItems.id, id))
          .returning();
        await recordChanges(tx, {
          entity: 'tourism_item',
          userId: auth.user.id,
          changes: (
            [
              'slug',
              'kind',
              'published',
              'featured',
              'position',
              'city',
              'state',
              'priceFrom',
              'durationLabel',
              'gallery',
              'content',
            ] as const
          ).map((key) => ({ key: `${before.slug}.${key}`, from: before[key], to: values[key] })),
        });
        return saved!;
      });
      await this.audit.record({
        action: 'tourism.updated',
        actorUserId: auth.user.id,
        targetType: 'tourism_item',
        targetId: id,
        ip: meta.ip,
      });
      await this.dropUnusedPhotos(id, [
        ...row.gallery,
        ...Object.values(row.content).flatMap((c) => (c?.image ? [c.image] : [])),
      ]);
      return (await this.withOperators([row]))[0]!;
    } catch (error) {
      if (isUnique(error)) throw this.slugTaken();
      throw error;
    }
  }

  async remove(
    id: string,
    auth: Authenticated,
    meta: RequestMeta,
    organizationId?: string,
  ): Promise<void> {
    const before = organizationId ? await this.getOf(organizationId, id) : await this.get(id);
    const files = await this.database.db
      .select({ key: tourismPhotos.storageKey })
      .from(tourismPhotos)
      .where(eq(tourismPhotos.itemId, id));
    try {
      await this.database.db.transaction(async (tx) => {
        await tx.delete(tourismItems).where(eq(tourismItems.id, id));
        await recordChanges(tx, {
          entity: 'tourism_item',
          userId: auth.user.id,
          changes: [{ key: `${before.slug}.deleted`, from: false, to: true }],
        });
      });
    } catch (error) {
      // Departures with bookings keep the offer alive (the bookings restrict their deletion).
      const code = (error as { cause?: { code?: string } }).cause?.code;
      if (code === '23001' || code === '23503') {
        throw ApiException.conflict('Tiene reservas: despublícala en lugar de borrarla.');
      }
      throw error;
    }
    for (const file of files) await this.storage.delete(file.key).catch(() => undefined);
    await this.audit.record({
      action: 'tourism.deleted',
      actorUserId: auth.user.id,
      targetType: 'tourism_item',
      targetId: id,
      ip: meta.ip,
    });
  }

  private slugTaken() {
    return ApiException.conflict('Ya existe una oferta con esa dirección.');
  }
}
