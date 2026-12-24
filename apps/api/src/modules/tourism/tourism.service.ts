import { HttpStatus, Injectable } from '@nestjs/common';
import {
  LOCALES,
  httpsImageUrl,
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
import { and, asc, desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { tourismItems } from './tourism.schema.js';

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

const view = (row: Row): TourismItem => ({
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
  updatedAt: row.updatedAt.toISOString(),
});

/** Tourism offers: the public reads published ones, platform admins manage all (ADR-117). */
@Injectable()
export class TourismService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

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
    return rows.map(view);
  }

  async getPublic(slug: string): Promise<TourismItem> {
    const [row] = await this.database.db
      .select()
      .from(tourismItems)
      .where(and(eq(tourismItems.slug, slug), eq(tourismItems.published, true)));
    if (!row) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    return view(row);
  }

  async listAll(): Promise<TourismItem[]> {
    const rows = await this.database.db
      .select()
      .from(tourismItems)
      .orderBy(asc(tourismItems.kind), asc(tourismItems.position), asc(tourismItems.slug));
    return rows.map(view);
  }

  async get(id: string): Promise<TourismItem> {
    const [row] = await this.database.db.select().from(tourismItems).where(eq(tourismItems.id, id));
    if (!row) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    return view(row);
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
      const image = httpsImageUrl(raw?.image);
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
          .map((url) => httpsImageUrl(url))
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

  async create(input: SaveTourismItemRequest, auth: Authenticated, meta: RequestMeta) {
    const values = this.clean(input);
    try {
      const [row] = await this.database.db
        .insert(tourismItems)
        .values({ ...values, createdBy: auth.user.id })
        .returning();
      await this.audit.record({
        action: 'tourism.created',
        actorUserId: auth.user.id,
        targetType: 'tourism_item',
        targetId: row!.id,
        ip: meta.ip,
      });
      return view(row!);
    } catch (error) {
      if (isUnique(error)) throw this.slugTaken();
      throw error;
    }
  }

  async update(id: string, input: SaveTourismItemRequest, auth: Authenticated, meta: RequestMeta) {
    const values = this.clean(input);
    const before = await this.get(id);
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
      return view(row);
    } catch (error) {
      if (isUnique(error)) throw this.slugTaken();
      throw error;
    }
  }

  async remove(id: string, auth: Authenticated, meta: RequestMeta): Promise<void> {
    const before = await this.get(id);
    await this.database.db.transaction(async (tx) => {
      await tx.delete(tourismItems).where(eq(tourismItems.id, id));
      await recordChanges(tx, {
        entity: 'tourism_item',
        userId: auth.user.id,
        changes: [{ key: `${before.slug}.deleted`, from: false, to: true }],
      });
    });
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
